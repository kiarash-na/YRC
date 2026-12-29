import "server-only";

import { listEvents } from "@/db/events";
import { ToolInputError } from "@/lib/agent/errors";
import type { DesignPreview, InstagramPreview, JournalPreview } from "@/lib/agent/event-preview";
import { assertMediaExists } from "@/lib/agent/require-media";
import type { AgentTool } from "@/lib/agent/tools";
import { BRAND_FORMATS } from "@/lib/brand";
import { DocumentError, readGoogleLink } from "@/lib/documents";
import { getConnection, InstagramError, publishImage } from "@/lib/instagram";
import {
  createJournalPost,
  getJournalPost,
  JournalError,
  journalFields,
  listJournalPosts,
  updateJournalPost,
  type JournalInput,
  type JournalPost,
} from "@/lib/journal-admin";
import { checkCaption, DesignError, designJpegUrl, getDesign, listDesigns, markPosted, saveDesign } from "@/lib/studio/designs";
import { normalizeSpec, renderUrl, SPEC_SCHEMA, SpecError, TEMPLATES, type DesignSpec } from "@/lib/studio/spec";

/**
 * The Agent's content tools: Google Docs/Sheets/Slides links, journal posts
 * (drafts and publishing), Studio designs (rendered from the brand
 * templates) and posting saved designs to Instagram. Writes are mutating:
 * each shows an approval card with exactly what will be saved or posted.
 */

type Input = Record<string, unknown>;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

function str(input: Input, key: string, max = 500, required = false): string | undefined {
  const value = input[key];
  if (value == null || value === "") {
    if (required) throw new ToolInputError(`"${key}" is required.`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`"${key}" must be a string.`);
  return value.trim().slice(0, max);
}

/** Library errors are the model's to fix, like bad input. */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof JournalError || error instanceof DesignError || error instanceof SpecError || error instanceof InstagramError || error instanceof DocumentError) {
      throw new ToolInputError(error.message);
    }
    throw error;
  }
}

async function eventBySlug(slug: string | undefined): Promise<{ id: string; title: string } | null> {
  if (!slug) return null;
  const [event] = await listEvents({ slugs: [slug] });
  if (!event) throw new ToolInputError(`There is no event with the slug "${slug}". Use list_events to find it.`);
  return { id: event.id, title: event.title };
}

// ---------------------------------------------------------------------------
// Google links
// ---------------------------------------------------------------------------

const readLinkDocument: AgentTool = {
  definition: {
    name: "read_link_document",
    description:
      "Read the text of a Google Docs, Sheets (as CSV), Slides or Drive file link the admin pasted. The file must be shared as \"Anyone with the link\"; if it isn't, tell the admin how to share it or to download it as PDF/Word and drop it in the chat.",
    input_schema: obj({ url: { type: "string", description: "The docs.google.com or drive.google.com link" } }, ["url"]),
  },
  mutates: false,
  summarize: () => "Read a Google file",
  run: (input) =>
    guarded(async () => {
      const doc = await readGoogleLink(str(input, "url", 2000, true)!);
      return { kind: doc.kind, name: doc.name, ...(doc.pages ? { pages: doc.pages } : {}), truncated: doc.truncated, text: doc.text };
    }),
};

// ---------------------------------------------------------------------------
// Journal
// ---------------------------------------------------------------------------

const brief = (p: JournalPost) => ({ id: p.id, slug: p.slug, title: p.title, status: p.status, date: p.date, excerpt: p.excerpt, tags: p.tags });

const listPosts: AgentTool = {
  definition: {
    name: "list_journal_posts",
    description: "List journal posts (newest first): drafts and published, with id, slug, title, status, date, excerpt and tags.",
    input_schema: obj({ status: { type: "string", enum: ["draft", "published"] }, limit: { type: "number", description: "Default 30" } }),
  },
  mutates: false,
  summarize: () => "List journal posts",
  run: (input) =>
    guarded(async () => {
      const status = input.status === "draft" || input.status === "published" ? input.status : null;
      const limit = typeof input.limit === "number" ? Math.min(Math.max(1, Math.round(input.limit)), 100) : 30;
      const posts = (await listJournalPosts(200)).filter((p) => !status || p.status === status).slice(0, limit);
      return { posts: posts.map(brief) };
    }),
};

const getPost: AgentTool = {
  definition: {
    name: "get_journal_post",
    description: "Read one journal post in full (body as Markdown, cover, highlights), by id or slug. Read it before you revise it.",
    input_schema: obj({ id: { type: "string" }, slug: { type: "string" } }),
  },
  mutates: false,
  summarize: (input) => `Read journal post ${String(input.slug ?? input.id ?? "")}`,
  run: (input) =>
    guarded(async () => {
      const id = str(input, "id", 40);
      const slug = str(input, "slug", 90);
      if (!id && !slug) throw new ToolInputError('Give "id" or "slug".');
      const post = await getJournalPost(id ? { id } : { slug: slug! });
      if (!post) throw new ToolInputError("There is no such post. Use list_journal_posts.");
      return post;
    }),
};

const POST_FIELDS = {
  title: { type: "string", description: "Up to 160 characters" },
  slug: { type: "string", description: "a-z, 0-9, dashes; made from the title when left out" },
  excerpt: { type: "string", description: "One or two sentences for the journal list (≤ 300 characters)" },
  body: {
    type: "string",
    description:
      "Markdown (plain Markdown, no HTML or components): short paragraphs, ## headings, lists, **bold**, [links](https://yasrise.run/events/<slug>). Don't repeat the title as a heading.",
  },
  cover: { type: "string", description: "Media library path of the cover photo (from the chat or the event's gallery)" },
  highlights: { type: "array", items: { type: "string" }, description: "Media library paths of photos/clips for the strip under the post" },
  tags: { type: "array", items: { type: "string" }, description: "2–4 lowercase tags, e.g. community, long run, trail" },
  date: { type: "string", description: "YYYY-MM-DD; default today" },
  author: { type: "string", description: 'Default "Yas Rise Community"; the admin\'s name only when they say so' },
  event: { type: "string", description: "Slug of the event the post is about (links them)" },
  status: { type: "string", enum: ["draft", "published"], description: "draft (default) keeps it off the site; published only when the admin asks to publish" },
} as const;

function postInput(input: Input): { fields: JournalInput; status: "draft" | "published" | undefined; event: string | undefined } {
  const list = (key: string): string[] | undefined => {
    const value = input[key];
    if (value == null) return undefined;
    if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) throw new ToolInputError(`"${key}" must be a list of strings.`);
    return value as string[];
  };
  const fields: JournalInput = {};
  for (const key of ["title", "slug", "excerpt", "body", "cover", "date", "author"] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (typeof value !== "string") throw new ToolInputError(`"${key}" must be a string.`);
    fields[key] = value;
  }
  const tags = list("tags");
  if (tags) fields.tags = tags;
  const highlights = list("highlights");
  if (highlights) fields.highlights = highlights;
  const status = input.status === "published" ? "published" : input.status === "draft" ? "draft" : undefined;
  return { fields, status, event: str(input, "event", 120) };
}

function journalPreview(post: Omit<JournalPost, "id" | "updatedAt" | "eventId">, extra: Partial<JournalPreview> & Pick<JournalPreview, "mode">): JournalPreview {
  return {
    kind: "journal",
    title: post.title,
    slug: post.slug,
    status: post.status,
    excerpt: post.excerpt,
    cover: post.cover,
    date: post.date,
    author: post.author,
    tags: post.tags,
    body: post.body.length > 3000 ? `${post.body.slice(0, 3000)}…` : post.body,
    bodyChars: post.body.length,
    ...extra,
  };
}

const imagesOf = (highlights: unknown) => (Array.isArray(highlights) ? (highlights as string[]).map((src) => ({ src, type: "image" as const })) : []);

const savePost: AgentTool = {
  definition: {
    name: "save_journal_post",
    description:
      "Create a journal post (no id) or change one (id + only the fields that change). Saves as a draft unless status is \"published\". The admin sees the post and approves it first. Write in the brand voice; facts only from the event or the admin.",
    input_schema: obj({ id: { type: "string", description: "The post to change; leave out to create" }, ...POST_FIELDS }),
  },
  mutates: true,
  summarize: (input) => `${input.id ? "Update" : "Create"} journal post${input.title ? ` "${String(input.title)}"` : ""}`,
  prepare: (input) =>
    guarded(async () => {
      const { fields, status, event } = postInput(input);
      const linked = await eventBySlug(event);
      const id = str(input, "id", 40);
      if (!id) {
        const clean = journalFields(fields, { creating: true });
        await assertMediaExists(clean.cover, imagesOf(clean.highlights));
        const slug = clean.slug as string;
        const taken = await getJournalPost({ slug });
        if (taken) throw new ToolInputError(`A post with the slug "${slug}" already exists (id ${taken.id}). Change that one or pick another slug.`);
        const preview = journalPreview(
          {
            slug,
            title: clean.title as string,
            excerpt: (clean.excerpt as string) ?? "",
            cover: (clean.cover as string) ?? "",
            date: (clean.date as string) ?? new Date().toISOString().slice(0, 10),
            author: (clean.author as string) || "Yas Rise Community",
            tags: (clean.tags as string[]) ?? [],
            highlights: (clean.highlights as string[]) ?? [],
            body: clean.body as string,
            status: status ?? "draft",
          },
          { mode: "create", ...(linked ? { eventTitle: linked.title } : {}) },
        );
        return { summary: `${status === "published" ? "Publish" : "Save draft"} "${preview.title}"`, preview };
      }
      const before = await getJournalPost({ id });
      if (!before) throw new ToolInputError("There is no post with that id. Use list_journal_posts.");
      const clean = journalFields(fields, { creating: false });
      // Only what is new: an old post may still name a file that is gone.
      const isNew = (path: string) => path !== before.cover && !before.highlights.includes(path);
      await assertMediaExists(isNew(String(clean.cover)) ? clean.cover : undefined, imagesOf(clean.highlights).filter((image) => isNew(image.src)));
      const changed = Object.keys(clean).filter((k) => JSON.stringify(clean[k]) !== JSON.stringify((before as unknown as Record<string, unknown>)[k]));
      if (linked && linked.id !== before.eventId) changed.push("event");
      if (status && status !== before.status) changed.push("status");
      if (changed.length === 0) throw new ToolInputError("Nothing would change: every field already has that value.");
      const after = { ...before, ...(clean as Partial<JournalPost>), status: status ?? before.status };
      const preview = journalPreview(after, { mode: "update", changed, wasPublished: before.status === "published", ...(linked ? { eventTitle: linked.title } : {}) });
      const verb = status === "published" && before.status !== "published" ? "Publish" : status === "draft" && before.status === "published" ? "Unpublish" : "Update";
      return { summary: `${verb} "${after.title}" (${changed.join(", ")})`, preview };
    }),
  run: (input) =>
    guarded(async () => {
      const { fields, status, event } = postInput(input);
      const linked = await eventBySlug(event);
      if (linked) fields.eventId = linked.id;
      const id = str(input, "id", 40);
      const post = id ? await updateJournalPost(id, fields, status) : await createJournalPost(fields, status ?? "draft");
      return {
        ...brief(post),
        admin_url: `/admin/journal/${post.id}`,
        ...(post.status === "published" ? { public_url: `/journal/${post.slug}` } : {}),
      };
    }),
};

// ---------------------------------------------------------------------------
// Studio designs and Instagram
// ---------------------------------------------------------------------------

function specOf(input: Input): DesignSpec {
  const rest = { ...input };
  delete rest.caption;
  delete rest.event;
  try {
    return normalizeSpec(rest);
  } catch (error) {
    if (error instanceof SpecError) throw new ToolInputError(error.message);
    throw error;
  }
}

const saveDesignTool: AgentTool = {
  definition: {
    name: "save_design",
    description:
      "Make an Instagram post or story image from a brand template and save it to the media library (/YRC/Studio), with its caption. The admin sees the rendered image first: if they ask for changes, call it again with the changes. One poster per event (event-poster); other posts stay raw: a real run photo with a short hand-marker title (photo-title). Stories: format story.",
    input_schema: {
      ...SPEC_SCHEMA,
      properties: {
        ...SPEC_SCHEMA.properties,
        caption: { type: "string", description: "The Instagram caption: brand voice, the key facts, one ask, 3–6 hashtags (≤ 2200 characters). Stories need none." },
        event: { type: "string", description: "Slug of the event the design is for" },
      },
    },
  },
  mutates: true,
  summarize: (input) => `Save a ${String(input.template ?? "")} design${input.title ? ` "${String(input.title).replace(/\n/g, " ")}"` : ""}`,
  prepare: (input) =>
    guarded(async () => {
      const spec = specOf(input);
      const caption = checkCaption(input.caption);
      const linked = await eventBySlug(str(input, "event", 120));
      const { width, height, label } = BRAND_FORMATS[spec.format];
      const preview: DesignPreview = {
        kind: "design",
        template: TEMPLATES[spec.template].label,
        format: label,
        width,
        height,
        imageUrl: renderUrl(spec),
        caption,
        ...(linked ? { eventTitle: linked.title } : {}),
      };
      return { summary: `Save ${TEMPLATES[spec.template].label} (${label}) "${spec.title.replace(/\n/g, " ")}"`, preview };
    }),
  run: (input, ctx) =>
    guarded(async () => {
      const spec = specOf(input);
      const linked = await eventBySlug(str(input, "event", 120));
      const design = await saveDesign(spec, { caption: input.caption, eventId: linked?.id ?? null, userId: ctx.admin.id });
      return { id: design.id, image_path: design.imagePath, format: design.format, caption: design.caption, studio_url: `/admin/studio#design-${design.id}` };
    }),
};

const listDesignsTool: AgentTool = {
  definition: {
    name: "list_designs",
    description: "List saved Studio designs (newest first): id, template, format, title, caption, image path, the event, and whether it is on Instagram.",
    input_schema: obj({ limit: { type: "number", description: "Default 20" } }),
  },
  mutates: false,
  summarize: () => "List saved designs",
  run: (input) =>
    guarded(async () => {
      const limit = typeof input.limit === "number" ? Math.min(Math.max(1, Math.round(input.limit)), 60) : 20;
      const designs = await listDesigns(limit);
      const connection = await getConnection();
      return {
        instagram: connection ? `connected as @${connection.username}` : "not connected",
        designs: designs.map((d) => ({
          id: d.id,
          template: d.template,
          format: d.format,
          title: d.title,
          caption: d.caption,
          image_path: d.imagePath,
          event: d.eventSlug,
          on_instagram: Boolean(d.postedAt),
        })),
      };
    }),
};

const publishInstagram: AgentTool = {
  definition: {
    name: "publish_instagram",
    description:
      "Post a saved Studio design (save_design first) to the connected Instagram account: placement feed (with the design's caption; post or square format) or story. Only when the admin asks to post. Live and public at once; it can't be undone from here.",
    input_schema: obj(
      {
        design_id: { type: "string" },
        placement: { type: "string", enum: ["feed", "story"] },
      },
      ["design_id", "placement"],
    ),
  },
  mutates: true,
  summarize: (input) => `Post design to Instagram (${String(input.placement ?? "feed")})`,
  prepare: (input) =>
    guarded(async () => {
      const placement = input.placement === "story" ? "story" : "feed";
      const design = await getDesign(str(input, "design_id", 40, true)!);
      if (!design) throw new ToolInputError("There is no saved design with that id. Use list_designs.");
      if (placement === "feed" && design.format === "story") throw new ToolInputError("A story-format design can only be posted as a story. Save a post-format version for the feed.");
      if (placement === "feed" && !design.caption) throw new ToolInputError("This design has no caption yet. Ask the admin for one, or save the design again with a caption.");
      const connection = await getConnection();
      if (!connection) throw new ToolInputError("Instagram isn't connected. The admin connects it on /admin/studio first.");
      const format = BRAND_FORMATS[design.format as keyof typeof BRAND_FORMATS] ?? BRAND_FORMATS.post;
      const preview: InstagramPreview = {
        kind: "instagram",
        placement,
        account: `@${connection.username}`,
        title: design.title,
        imagePath: design.imagePath,
        width: format.width,
        height: format.height,
        caption: placement === "feed" ? design.caption : "",
      };
      return { summary: `Post "${design.title}" to @${connection.username}${placement === "story" ? " as a story" : ""}`, preview };
    }),
  run: (input) =>
    guarded(async () => {
      const placement = input.placement === "story" ? "story" : "feed";
      const design = await getDesign(str(input, "design_id", 40, true)!);
      if (!design) throw new ToolInputError("There is no saved design with that id.");
      const posted = await publishImage({ imageUrl: designJpegUrl(design.imagePath), caption: design.caption, placement });
      await markPosted(design.id, posted.mediaId);
      return { posted: true, media_id: posted.mediaId, permalink: posted.permalink, account: `@${posted.username}` };
    }),
};

export const contentTools: AgentTool[] = [readLinkDocument, listPosts, getPost, savePost, saveDesignTool, listDesignsTool, publishInstagram];
