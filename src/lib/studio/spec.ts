import { BRAND_FORMATS, type BrandFormat } from "@/lib/brand";

/**
 * Studio designs as data. A design is a template plus a few fields (a
 * DesignSpec); src/lib/studio/render.tsx draws it with the brand
 * (src/lib/brand.ts) through next/og. The same spec comes from the Studio
 * form, the Agent's design_social tool and a saved design's row, so this
 * file checks and cleans it for all three. Client-safe.
 */

export const TEMPLATES = {
  "photo-title": {
    label: "Photo + title",
    description:
      "A raw run photo with the hand-marker title over it, the run number and the YRC (× partner) sign-off. The look of the weekly posts.",
    needsPhoto: true,
    fields: ["photo", "title", "number", "partner", "titleStyle"],
  },
  "event-poster": {
    label: "Event poster",
    description:
      "The one poster an event gets: meta row, big title, date / time / meeting point rows, a pill (FREE ENTRY, ALL PACES). On a photo or on dark grain.",
    needsPhoto: false,
    fields: ["photo", "meta", "title", "details", "pill", "partner", "titleStyle"],
  },
  lineup: {
    label: "Lineup",
    description: "What's coming up: up to 5 runs, each with its day, name and place, under a big title. Dark with grain.",
    needsPhoto: false,
    fields: ["title", "items", "meta"],
  },
  announcement: {
    label: "Announcement",
    description: "News in a few words: a kicker, a title, a short text and one highlighted line. Dark or paper.",
    needsPhoto: false,
    fields: ["kicker", "title", "text", "highlight", "paper", "titleStyle"],
  },
} as const;

export type TemplateId = keyof typeof TEMPLATES;
export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[];

/** One filled-in example per template: the Studio's starting points and the brand page's samples. */
export const TEMPLATE_EXAMPLES = {
  "photo-title": { template: "photo-title", title: "YRC\nMunich", number: "#12", partner: "Tante Chylla", photo: "/YRC/Community/IMG_2469.JPG" },
  "event-poster": {
    template: "event-poster",
    title: "Sunday\nLong Run",
    meta: ["Community run", "18 km", "@yrc_munich"],
    details: [
      { label: "Date", value: "Sun 10 Jan" },
      { label: "Meet", value: "08:30 Reichenbachbrücke" },
      { label: "Pace", value: "6:00 /km, no drop" },
    ],
    pill: "Free entry",
  },
  lineup: {
    template: "lineup",
    title: "This\nWeek",
    items: [
      { day: "Tue 12", title: "Morning Run", place: "Tante Chylla" },
      { day: "Thu 14", title: "Intervals", place: "Olympiapark" },
      { day: "Sun 17", title: "Long Run", place: "Isar trails" },
    ],
  },
  announcement: {
    template: "announcement",
    kicker: "New",
    title: "Trail\nSeason",
    text: "From March we head out of the city once a month: Alps, lakes, real dirt. All paces, carpool from Munich.",
    highlight: "Sign up on yasrise.run",
  },
} as const satisfies Record<TemplateId, Record<string, unknown>>;

export type TitleStyle = "hollow" | "solid" | "mix";

export interface DesignSpec {
  template: TemplateId;
  format: BrandFormat;
  /** Big hand-marker title; "\n" breaks lines. */
  title: string;
  titleStyle: TitleStyle;
  /** Media library path of the background photo. */
  photo?: string;
  /** "#12": the run number under the title (photo-title). */
  number?: string;
  /** A partner's name for the "YRC Munich × Partner" sign-off. */
  partner?: string;
  /** Up to 3 short items across the top. */
  meta?: string[];
  /** Up to 4 label/value rows (event-poster). */
  details?: { label: string; value: string }[];
  /** One caps word or two in an outline pill (event-poster). */
  pill?: string;
  /** Up to 5 runs (lineup). */
  items?: { day: string; title: string; place?: string }[];
  /** Small line above the title (announcement). */
  kicker?: string;
  /** A short paragraph (announcement). */
  text?: string;
  /** One line on a tilted yellow bar (announcement). */
  highlight?: string;
  /** Paper background instead of dark (announcement). */
  paper?: boolean;
  /** Use yellow for the one accent (default true). */
  yellow: boolean;
}

export class SpecError extends Error {}

const clean = (value: unknown, max: number): string | undefined => {
  if (value == null) return undefined;
  if (typeof value !== "string" && typeof value !== "number") throw new SpecError("Text fields must be text.");
  const text = String(value)
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
  if (!text) return undefined;
  if (text.length > max) throw new SpecError(`"${text.slice(0, 30)}…" is too long (at most ${max} characters).`);
  return text;
};

function list<T>(value: unknown, max: number, name: string, each: (item: unknown) => T | undefined): T[] | undefined {
  if (value == null) return undefined;
  if (!Array.isArray(value)) throw new SpecError(`"${name}" must be a list.`);
  if (value.length > max) throw new SpecError(`"${name}" takes at most ${max} items.`);
  const out = value.map(each).filter((x): x is T => x !== undefined);
  return out.length ? out : undefined;
}

const PHOTO_PATH = /^\/[\w\-./ ()%]+\.(jpe?g|png|webp|heic|heif|avif|gif)$/i;

/** A spec from anywhere (form, Agent, URL) checked and cleaned. Throws SpecError. */
export function normalizeSpec(input: unknown): DesignSpec {
  if (!input || typeof input !== "object") throw new SpecError("A design needs a template and a title.");
  const raw = input as Record<string, unknown>;
  const template = raw.template;
  if (typeof template !== "string" || !(template in TEMPLATES)) {
    throw new SpecError(`"template" must be one of ${TEMPLATE_IDS.join(", ")}.`);
  }
  const id = template as TemplateId;
  const format = raw.format ?? "post";
  if (typeof format !== "string" || !(format in BRAND_FORMATS)) throw new SpecError('"format" must be post, story or square.');
  const title = clean(raw.title, 80);
  if (!title) throw new SpecError("A design needs a title.");
  if (title.split("\n").length > 4) throw new SpecError("Keep the title to at most 4 lines.");
  const titleStyle = raw.titleStyle ?? (id === "photo-title" ? "hollow" : "mix");
  if (titleStyle !== "hollow" && titleStyle !== "solid" && titleStyle !== "mix") {
    throw new SpecError('"titleStyle" must be hollow, solid or mix.');
  }
  const photo = clean(raw.photo, 300);
  if (photo && (!PHOTO_PATH.test(photo) || photo.includes(".."))) {
    throw new SpecError(`"${photo}" isn't a photo in the media library (a path like /YRC/Events/run.jpg; videos can't be used).`);
  }
  if (TEMPLATES[id].needsPhoto && !photo) throw new SpecError(`The ${TEMPLATES[id].label} template needs a photo.`);

  const spec: DesignSpec = {
    template: id,
    format: format as BrandFormat,
    title,
    titleStyle,
    yellow: raw.yellow !== false,
  };
  if (photo) spec.photo = photo;
  const number = clean(raw.number, 12);
  if (number) spec.number = number;
  const partner = clean(raw.partner, 40);
  if (partner) spec.partner = partner;
  const meta = list(raw.meta, 3, "meta", (m) => clean(m, 28));
  if (meta) spec.meta = meta;
  const details = list(raw.details, 4, "details", (d) => {
    if (!d || typeof d !== "object") throw new SpecError('Each detail needs a "label" and a "value".');
    const row = d as Record<string, unknown>;
    const label = clean(row.label, 16);
    const value = clean(row.value, 48);
    return label && value ? { label, value } : undefined;
  });
  if (details) spec.details = details;
  const pill = clean(raw.pill, 20);
  if (pill) spec.pill = pill;
  const items = list(raw.items, 5, "items", (d) => {
    if (!d || typeof d !== "object") throw new SpecError('Each lineup item needs a "day" and a "title".');
    const row = d as Record<string, unknown>;
    const day = clean(row.day, 12);
    const itemTitle = clean(row.title, 40);
    const place = clean(row.place, 40);
    return day && itemTitle ? { day, title: itemTitle, ...(place ? { place } : {}) } : undefined;
  });
  if (items) spec.items = items;
  if (id === "lineup" && !items) throw new SpecError("A lineup needs at least one item (day and title).");
  const kicker = clean(raw.kicker, 40);
  if (kicker) spec.kicker = kicker;
  const text = clean(raw.text, 320);
  if (text) spec.text = text;
  const highlight = clean(raw.highlight, 40);
  if (highlight) spec.highlight = highlight;
  if (raw.paper === true) spec.paper = true;
  return spec;
}

/** The spec as a URL-safe string (for the render route and previews). */
export function encodeSpec(spec: DesignSpec): string {
  const bytes = new TextEncoder().encode(JSON.stringify(spec));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeSpec(value: string): DesignSpec {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return normalizeSpec(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (error) {
    if (error instanceof SpecError) throw error;
    throw new SpecError("That design link is broken.");
  }
}

/** Where the admin pages load a design's preview from. */
export function renderUrl(spec: DesignSpec): string {
  return `/admin/studio/render?spec=${encodeSpec(spec)}`;
}

/** A short file name for a saved design: "event-poster-sunday-long-run". */
export function designFileName(spec: DesignSpec): string {
  const words = spec.title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${spec.template}-${spec.format}${words ? `-${words}` : ""}.png`;
}

/** What the Agent's tool schema says about the fields. */
export const SPEC_SCHEMA = {
  type: "object",
  properties: {
    template: { type: "string", enum: TEMPLATE_IDS, description: TEMPLATE_IDS.map((t) => `${t}: ${TEMPLATES[t].description}`).join(" | ") },
    format: { type: "string", enum: ["post", "story", "square"], description: "post 1080×1350 (default), story 1080×1920, square 1080×1080" },
    title: { type: "string", description: 'Hand-marker title, short (1–4 words a line, "\\n" between lines), e.g. "YRC\\nMunich" or "Sunday\\nLong Run"' },
    titleStyle: { type: "string", enum: ["hollow", "solid", "mix"], description: "hollow = outline only (the feed look), mix = lines alternate solid / hollow" },
    photo: { type: "string", description: "Media library path of a photo (from the chat or an event's gallery). Required for photo-title." },
    number: { type: "string", description: 'Run number, e.g. "#12" (photo-title)' },
    partner: { type: "string", description: 'Partner for the sign-off "YRC Munich × Partner", e.g. "Tante Chylla"' },
    meta: { type: "array", items: { type: "string" }, description: 'Up to 3 short caps items across the top, e.g. ["COMMUNITY RUN", "FREE", "@YRC_MUNICH"]' },
    details: {
      type: "array",
      items: { type: "object", properties: { label: { type: "string" }, value: { type: "string" } }, required: ["label", "value"] },
      description: 'Up to 4 rows, e.g. [{"label":"DATE","value":"SAT 16 JAN"},{"label":"MEET","value":"08:00 KOCHEL STATION"}]',
    },
    pill: { type: "string", description: 'One or two caps words in an outline pill, e.g. "FREE ENTRY"' },
    items: {
      type: "array",
      items: { type: "object", properties: { day: { type: "string" }, title: { type: "string" }, place: { type: "string" } }, required: ["day", "title"] },
      description: 'Lineup rows, e.g. [{"day":"TUE 23","title":"Morning Run","place":"Tante Chylla"}]',
    },
    kicker: { type: "string" },
    text: { type: "string", description: "Announcement paragraph, at most 320 characters" },
    highlight: { type: "string", description: "Announcement: one line on a yellow bar" },
    paper: { type: "boolean", description: "Announcement on paper instead of dark" },
    yellow: { type: "boolean", description: "Use the yellow accent (default true; at most one yellow thing)" },
  },
  required: ["template", "title"],
  additionalProperties: false,
} as const;
