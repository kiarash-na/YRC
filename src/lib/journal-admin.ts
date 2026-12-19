import "server-only";

import { revalidatePath } from "next/cache";

import { dbErrorMessage } from "@/lib/action-result";
import { isE2ERequest } from "@/lib/e2e";
import { MEDIA_FOLDERS } from "@/lib/media-folders";
import { fileUploads } from "@/lib/media-library";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Journal posts for the admin: drafts and published posts in `posts`
 * (0006, `status` and `event_id` from 0020). The public pages read only
 * published posts (RLS). Used by /admin/journal and the Agent's journal
 * tools; callers run requireAdmin() first. Bodies are Markdown (the public
 * page compiles them as plain Markdown, so a post can't break the page).
 * In e2e test mode writes are checked but never sent (e2e/README.md).
 */

export class JournalError extends Error {}

export type PostStatus = "draft" | "published";

export interface JournalPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  date: string;
  author: string;
  tags: string[];
  highlights: string[];
  body: string;
  status: PostStatus;
  eventId: string | null;
  updatedAt: string;
}

export interface JournalInput {
  slug?: string;
  title?: string;
  excerpt?: string;
  cover?: string;
  date?: string;
  author?: string;
  tags?: string[];
  highlights?: string[];
  body?: string;
  eventId?: string | null;
}

const SELECT = "id, slug, title, excerpt, cover, date, author, tags, highlights, body, status, event_id, updated_at";

type Row = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  date: string;
  author: string;
  tags: string[] | null;
  highlights: string[] | null;
  body: string;
  status: string;
  event_id: string | null;
  updated_at: string;
};

function toPost(row: Row): JournalPost {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    cover: row.cover,
    date: row.date,
    author: row.author,
    tags: row.tags ?? [],
    highlights: row.highlights ?? [],
    body: row.body,
    status: row.status === "draft" ? "draft" : "published",
    eventId: row.event_id,
    updatedAt: row.updated_at,
  };
}

/** A database error as a JournalError with a human reason; the raw one is logged. */
function dbFailure(what: string, error: { code?: string; message?: string } | null): JournalError {
  console.error(`journal: ${what}:`, error?.message ?? "no row returned");
  return new JournalError(`${what}: ${dbErrorMessage(error, { unique: "that slug is already taken." })}`);
}

export function postSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) || "post"
  );
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MEDIA_RE = /^\/[\w\-./ ()%]+$/;

/** The fields to write, checked. Throws JournalError. */
export function journalFields(input: JournalInput, { creating }: { creating: boolean }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const text = (key: keyof JournalInput, max: number, required = false) => {
    const value = input[key];
    if (value === undefined) {
      if (required) throw new JournalError(`A post needs a ${key}.`);
      return;
    }
    if (typeof value !== "string") throw new JournalError(`"${key}" must be text.`);
    const trimmed = value.trim();
    if (required && !trimmed) throw new JournalError(`A post needs a ${key}.`);
    if (trimmed.length > max) throw new JournalError(`The ${key} is too long (at most ${max} characters).`);
    return trimmed;
  };
  const title = text("title", 160, creating);
  if (title !== undefined) out.title = title;
  const slug = input.slug !== undefined ? text("slug", 90) : creating && title ? postSlug(title) : undefined;
  if (slug !== undefined) {
    if (!SLUG_RE.test(slug)) throw new JournalError(`The slug "${slug}" may only use a-z, 0-9 and dashes.`);
    out.slug = slug;
  }
  const excerpt = text("excerpt", 300);
  if (excerpt !== undefined) out.excerpt = excerpt;
  const body = text("body", 60_000, creating);
  if (body !== undefined) out.body = body;
  const author = text("author", 80);
  if (author !== undefined) out.author = author;
  const cover = text("cover", 300);
  if (cover !== undefined) {
    if (cover && (!MEDIA_RE.test(cover) || cover.includes(".."))) throw new JournalError("The cover must be a media library path like /YRC/Journal/photo.jpg.");
    out.cover = cover;
  }
  const date = text("date", 10);
  if (date !== undefined) {
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) throw new JournalError("The date must be YYYY-MM-DD.");
    out.date = date;
  }
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags) || input.tags.some((t) => typeof t !== "string")) throw new JournalError('"tags" must be a list of words.');
    out.tags = [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 8);
  }
  if (input.highlights !== undefined) {
    if (!Array.isArray(input.highlights) || input.highlights.some((p) => typeof p !== "string" || !MEDIA_RE.test(p))) {
      throw new JournalError('"highlights" must be a list of media library paths.');
    }
    out.highlights = input.highlights.slice(0, 24);
  }
  if (input.eventId !== undefined) out.event_id = input.eventId;
  return out;
}

export async function listJournalPosts(limit = 100): Promise<JournalPost[]> {
  const { data, error } = await createAdminClient()
    .from("posts")
    .select(SELECT)
    .order("date", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw dbFailure("Couldn't load the journal", error);
  return (data as Row[]).map(toPost);
}

export async function getJournalPost(key: { id?: string; slug?: string }): Promise<JournalPost | null> {
  const query = createAdminClient().from("posts").select(SELECT);
  const { data, error } = await (key.id ? query.eq("id", key.id) : query.eq("slug", key.slug ?? "")).maybeSingle();
  if (error) throw dbFailure("Couldn't load the post", error);
  return data ? toPost(data as Row) : null;
}

function revalidateJournal(slugs: string[]) {
  revalidatePath("/journal");
  for (const slug of slugs) revalidatePath(`/journal/${slug}`);
  revalidatePath("/admin/journal");
  revalidatePath("/sitemap.xml");
}

/** Chat uploads used by the post move into /YRC/Journal/<slug>/. */
async function fileMedia(fields: Record<string, unknown>, slug: string): Promise<Record<string, unknown>> {
  const media = { cover: fields.cover, gallery: Array.isArray(fields.highlights) ? (fields.highlights as string[]).map((src) => ({ src, type: "image" as const })) : undefined };
  const { fields: filed } = await fileUploads(media, `${MEDIA_FOLDERS.journal}/${slug}`);
  return {
    ...fields,
    ...(fields.cover !== undefined ? { cover: filed.cover } : {}),
    ...(Array.isArray(fields.highlights) ? { highlights: (filed.gallery as { src: string }[]).map((m) => m.src) } : {}),
  };
}

/** What a write would have stored, for e2e mode (nothing is written). */
function dryRun(fields: Record<string, unknown>, status: PostStatus, before?: JournalPost): JournalPost {
  const base: JournalPost = before ?? {
    id: "00000000-0000-4000-8000-0000000a0001",
    slug: "",
    title: "",
    excerpt: "",
    cover: "",
    date: new Date().toISOString().slice(0, 10),
    author: "Yas Rise Community",
    tags: [],
    highlights: [],
    body: "",
    status,
    eventId: null,
    updatedAt: new Date().toISOString(),
  };
  const { event_id, ...rest } = fields;
  return { ...base, ...(rest as Partial<JournalPost>), ...(event_id !== undefined ? { eventId: event_id as string | null } : {}), status };
}

export async function createJournalPost(input: JournalInput, status: PostStatus = "draft"): Promise<JournalPost> {
  const fields = journalFields(input, { creating: true });
  if (await isE2ERequest()) return dryRun(fields, status);
  const slug = fields.slug as string;
  const admin = createAdminClient();
  const { data: taken } = await admin.from("posts").select("id").eq("slug", slug).maybeSingle();
  if (taken) throw new JournalError(`A post with the slug "${slug}" already exists. Pick another slug or edit that post.`);
  const filed = await fileMedia(fields, slug);
  const { data, error } = await admin
    .from("posts")
    .insert({ date: new Date().toISOString().slice(0, 10), author: "Yas Rise Community", ...filed, status })
    .select(SELECT)
    .single();
  if (error || !data) throw dbFailure("The post wasn't saved", error);
  revalidateJournal([slug]);
  return toPost(data as Row);
}

export async function updateJournalPost(id: string, input: JournalInput, status?: PostStatus): Promise<JournalPost> {
  const before = await getJournalPost({ id });
  if (!before) throw new JournalError("That post doesn't exist any more.");
  const fields = journalFields(input, { creating: false });
  if (await isE2ERequest()) return dryRun(fields, status ?? before.status, before);
  const slug = (fields.slug as string | undefined) ?? before.slug;
  const admin = createAdminClient();
  if (slug !== before.slug) {
    const { data: taken } = await admin.from("posts").select("id").eq("slug", slug).maybeSingle();
    if (taken) throw new JournalError(`A post with the slug "${slug}" already exists.`);
  }
  const filed = await fileMedia(fields, slug);
  const { data, error } = await admin
    .from("posts")
    .update({ ...filed, ...(status ? { status } : {}), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(SELECT)
    .single();
  if (error || !data) throw dbFailure("The post wasn't saved", error);
  revalidateJournal([...new Set([before.slug, slug])]);
  return toPost(data as Row);
}

export async function deleteJournalPost(id: string): Promise<void> {
  if (await isE2ERequest()) return;
  const before = await getJournalPost({ id });
  if (!before) return;
  const { error } = await createAdminClient().from("posts").delete().eq("id", id);
  if (error) throw dbFailure("The post wasn't deleted", error);
  revalidateJournal([before.slug]);
}
