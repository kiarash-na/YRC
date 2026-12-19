import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, mediaTypeOf, normalizeEventGallery, type EventMedia } from "@/lib/content-shared";
import { ToolInputError } from "@/lib/agent/errors";
import type { EventDraft } from "@/lib/agent/event-preview";
import { BODY_TEMPLATE_PLACEHOLDERS } from "@/lib/event-template";

/**
 * The Agent's event input, without any database access: turning what a
 * model sends (create_event fields, update_event `changes`) into the exact
 * column values the admin form would save, with readable errors for anything
 * the database would refuse, and `eventIssues()`: what is worth fixing on an
 * event even though it saves (missing brief fields, template leftovers,
 * videos without posters…). Unit-tested in tests/agent-event-input.test.ts.
 */

type Input = Record<string, unknown>;

/** Every column the Agent may write, plus the route pseudo-fields. */
export const EVENT_INPUT_KEYS = [
  "title",
  "slug",
  "excerpt",
  "cover",
  "event_date",
  "end_date",
  "location",
  "city",
  "category",
  "registration_url",
  "recurrence",
  "start_time",
  "duration_minutes",
  "meeting_point",
  "finish_point",
  "capacity",
  "distance_km",
  "elevation_gain_m",
  "route_notes",
  "what_to_bring",
  "coach_tips",
  "overview",
  "gallery",
  "body",
  "route_gpx_path",
  "remove_route",
] as const;

/** update_event only: edit the gallery without resending it. */
export const GALLERY_EDIT_KEYS = ["add_to_gallery", "remove_from_gallery"] as const;

export const REQUIRED_EVENT_FIELDS = ["title", "slug", "excerpt", "cover", "event_date", "location", "city", "category"] as const;

/** How an events insert/update failure reads (constraint names from the migrations). */
export const EVENT_DB_ERRORS = {
  unique: "That slug is already taken. Choose another one.",
  events_duration_minutes_check: "Duration must be between 5 minutes and 3 days.",
  events_distance_km_check: "Distance must be more than 0 km.",
  events_elevation_gain_m_check: "Elevation gain can't be negative.",
  events_category_check: `category must be one of: ${EVENT_CATEGORIES.join(", ")}.`,
  events_capacity_check: "capacity must be a whole number from 1 to 10000.",
  events_gallery_check: "The gallery holds at most 40 items.",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ROUTE_PATH_RE = /^routes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.gpx$/;

const has = (input: Input, key: string) => Object.prototype.hasOwnProperty.call(input, key);

/** Text field: trimmed; "" / null → null; longer than `max` is an error, not a silent cut. */
/**
 * Some models HTML-escape their tool input ("Meet &amp; move", "&gt; sign-off").
 * Markdown would then show "&gt;" instead of starting the sign-off quote,
 * and nobody means a literal "&amp;" in event copy, so undo it.
 */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'" };
export const decodeEntities = (value: string) => value.replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g, (_, name: string) => ENTITIES[name]);

function text(input: Input, key: string, max: number, { required = false } = {}): string | null {
  const value = input[key];
  if (value == null || (typeof value === "string" && value.trim() === "")) {
    if (required) throw new ToolInputError(`"${key}" can't be empty.`);
    return null;
  }
  if (typeof value !== "string") throw new ToolInputError(`"${key}" must be a string.`);
  const trimmed = decodeEntities(value.replace(/\r\n?/g, "\n")).trim();
  if (trimmed.length > max) {
    throw new ToolInputError(`"${key}" is ${trimmed.length} characters; keep it to ${max}.`);
  }
  return trimmed;
}

/**
 * A number from what models send: 21.1, "21.1", "21,1" (decimal comma) and,
 * for whole-number fields, "1,200" / "1.200" / "1 200" (thousands), so an
 * elevation of "1,200" is never saved as 1.
 */
function numberOf(input: Input, key: string, { integer = false } = {}): number | null {
  const value = input[key];
  if (value == null || value === "") return null;
  let n = Number.NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string") {
    let raw = value.trim().replace(/\s*(km|m|min|minutes)$/i, "");
    if (integer && /^\d{1,3}([,. ]\d{3})+$/.test(raw)) raw = raw.replace(/[,. ]/g, "");
    n = Number(raw.replace(",", "."));
  }
  if (!Number.isFinite(n)) throw new ToolInputError(`"${key}" must be a number.`);
  return n;
}

/** A real calendar date as YYYY-MM-DD (2027-02-30 is refused). */
export function validDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function dateOf(input: Input, key: string, required: boolean): string | null {
  const value = text(input, key, 40, { required });
  if (value == null) return null;
  const date = value.slice(0, 10);
  if (!validDate(date) || (value.length > 10 && !/^[T ]/.test(value.slice(10)))) {
    throw new ToolInputError(`"${key}" must be a date as YYYY-MM-DD (got "${value}").`);
  }
  return date;
}

/**
 * "07:45", "7:45", "07:45:00" (as get_event returns it), "7.45", "7:45 pm"
 * → "HH:MM".
 */
export function normalizeTime(value: string): string | null {
  const m = value.trim().toLowerCase().match(/^(\d{1,2})(?:[:.h](\d{2}))?(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? "0");
  const meridiem = m[4]?.replaceAll(".", "");
  if (m[2] == null && !meridiem) return null; // a bare "7" is too vague
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem === "pm" ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * An ImageKit path from what a model may send: "/YRC/x.jpg", a full
 * https://ik.imagekit.io/<id>/YRC/x.jpg URL, or either with a "?tr=…"
 * query. Spaces are stored encoded (like the admin form does). Null when
 * it isn't an ImageKit file at all.
 */
export function toImageKitPath(raw: string, endpoint = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT ?? ""): string | null {
  let value = raw.trim();
  if (!value) return null;
  const base = endpoint.replace(/\/+$/, "");
  if (base && value.startsWith(`${base}/`)) value = value.slice(base.length);
  else if (/^https?:\/\//i.test(value)) {
    const m = value.match(/^https?:\/\/ik\.imagekit\.io\/[^/]+(\/.+)$/i);
    if (!m) return null;
    value = m[1];
  }
  value = value.split(/[?#]/)[0];
  if (!value.startsWith("/") || value.startsWith("//") || value.length > 500) return null;
  return /\s/.test(value) ? encodeURI(value) : value;
}

/** "Long run", "long_run", "Trail run" → "long-run", "trail"; null if unknown. */
export function normalizeCategory(raw: string): (typeof EVENT_CATEGORIES)[number] | null {
  const value = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const slugs = EVENT_CATEGORIES as readonly string[];
  if (slugs.includes(value)) return value as (typeof EVENT_CATEGORIES)[number];
  for (const [slug, label] of Object.entries(EVENT_CATEGORY_LABELS)) {
    if (label.toLowerCase().replace(/\s+/g, "-") === value) return slug as (typeof EVENT_CATEGORIES)[number];
  }
  return null;
}

/** A URL slug from free text: "Sunday Long Run!" → "sunday-long-run". */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
}

function slugOf(input: Input, key = "slug"): string {
  const raw = text(input, key, 200, { required: true })!;
  const slug = raw.toLowerCase().replace(/[\s_]+/g, "-");
  if (!SLUG_RE.test(slug)) {
    throw new ToolInputError(`"${key}" may only contain a-z, 0-9 and single dashes (e.g. "${slugify(raw) || "sunday-long-run"}").`);
  }
  return slug;
}

/** Spots on an event: a whole number 1–10000, or null = unlimited. */
export function capacityOf(value: unknown): number | null {
  const word = typeof value === "string" ? value.trim().toLowerCase() : value;
  if (word == null || word === "" || word === "unlimited" || word === "none" || word === "null") return null;
  const n = typeof word === "number" ? word : typeof word === "string" ? Number(word.replace(/^(\d{1,2})[,. ](\d{3})$/, "$1$2")) : Number.NaN;
  if (!Number.isInteger(n) || n < 1 || n > 10_000) {
    throw new ToolInputError("capacity must be a whole number from 1 to 10000, or null for unlimited.");
  }
  return n;
}

function galleryItems(value: unknown, key: string): EventMedia[] {
  let list = value;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    } catch {
      throw new ToolInputError(`"${key}" must be an array of {src, type, poster, alt} items.`);
    }
  }
  if (list == null) return [];
  if (!Array.isArray(list)) throw new ToolInputError(`"${key}" must be an array of {src, type, poster, alt} items.`);
  const prepared = list.map((item, i) => {
    const record = typeof item === "string" ? { src: item } : (item as Record<string, unknown> | null);
    const src = record && typeof record.src === "string" ? toImageKitPath(record.src) : null;
    if (!src) throw new ToolInputError(`${key}[${i}] needs "src": an ImageKit path like /YRC/Events/IMG_1.jpg.`);
    const poster = record && typeof record.poster === "string" && record.poster.trim() ? toImageKitPath(record.poster) : undefined;
    if (poster === null) throw new ToolInputError(`${key}[${i}].poster must be an ImageKit image path.`);
    return { ...record, src, ...(poster ? { poster } : {}) };
  });
  const unique = prepared.filter((item, i) => prepared.findIndex((other) => other.src === item.src) === i);
  if (unique.length > 40) throw new ToolInputError(`The gallery holds at most 40 items (${key} has ${unique.length}).`);
  // A clip is a video whatever the model called it (the gallery plays it).
  return normalizeEventGallery(unique).map((m) =>
    m.type !== "video" && /\.(mov|mp4|m4v|webm)$/i.test(m.src) ? { ...m, type: "video" as const } : m,
  );
}

export interface EventInput {
  /** Column values to write (only the keys that were given). */
  fields: Partial<Omit<EventDraft, never>> & Record<string, unknown>;
  /** A GPX uploaded in the chat ("routes/<uuid>.gpx"), or removing the route. */
  route?: { path: string } | { remove: true };
  /** update_event: items to append to / paths to drop from the current gallery. */
  galleryAdd?: EventMedia[];
  galleryRemove?: string[];
}

/**
 * Validates and normalizes event fields. `mode: "create"` requires the
 * required columns; "update" takes any subset (the `changes` of
 * update_event). Unknown keys are refused, so a misspelt field never
 * silently does nothing.
 */
export function normalizeEventInput(input: Input, mode: "create" | "update"): EventInput {
  const allowed = new Set<string>([...EVENT_INPUT_KEYS, ...(mode === "update" ? GALLERY_EDIT_KEYS : [])]);
  const unknown = Object.keys(input).filter((k) => !allowed.has(k));
  if (unknown.length) {
    throw new ToolInputError(
      `Unknown event field${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}. Valid fields: ${[...allowed].join(", ")}.`,
    );
  }
  if (mode === "create") {
    const missing = REQUIRED_EVENT_FIELDS.filter((k) => input[k] == null || input[k] === "");
    if (missing.length) {
      throw new ToolInputError(`Missing required field${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Ask the admin for what you don't know.`);
    }
  }

  const fields: EventInput["fields"] = {};
  const give = (key: string) => has(input, key);

  if (give("title")) fields.title = text(input, "title", 200, { required: true })!;
  if (give("slug")) fields.slug = slugOf(input);
  if (give("excerpt")) fields.excerpt = text(input, "excerpt", 500, { required: true })!;
  if (give("location")) fields.location = text(input, "location", 200, { required: true })!;
  if (give("city")) fields.city = text(input, "city", 100, { required: true })!;
  if (give("cover")) {
    const raw = text(input, "cover", 600, { required: true })!;
    const cover = toImageKitPath(raw);
    if (!cover) throw new ToolInputError('"cover" must be an ImageKit image path like /YRC/Events/IMG_1.jpg (upload it in the chat first).');
    if (mediaTypeOf(cover) === "video") throw new ToolInputError('"cover" must be a photo, not a video. Put the video in the gallery.');
    fields.cover = cover;
  }
  if (give("event_date")) fields.event_date = dateOf(input, "event_date", true)!;
  if (give("end_date")) fields.end_date = dateOf(input, "end_date", false);
  if (fields.event_date && fields.end_date && fields.end_date < fields.event_date) {
    throw new ToolInputError("end_date can't be before event_date.");
  }
  if (fields.end_date && fields.end_date === fields.event_date) fields.end_date = null;
  if (give("category")) {
    const raw = text(input, "category", 40, { required: true })!;
    const category = normalizeCategory(raw);
    if (!category) throw new ToolInputError(`category must be one of: ${EVENT_CATEGORIES.join(", ")} (got "${raw}").`);
    fields.category = category;
  }
  if (give("recurrence")) {
    const raw = input.recurrence;
    const value = typeof raw === "string" ? raw.trim().toLowerCase() : raw;
    if (value === "weekly") fields.recurrence = "weekly";
    else if (
      value == null ||
      value === false ||
      ["", "none", "null", "no", "once", "one-off", "oneoff", "one off", "single"].includes(value as string)
    ) {
      fields.recurrence = null;
    }
    else throw new ToolInputError('recurrence must be "weekly" or null (a one-off event).');
  }
  if (give("start_time")) {
    const raw = text(input, "start_time", 20);
    if (raw == null) fields.start_time = null;
    else {
      const time = normalizeTime(raw);
      if (!time) throw new ToolInputError(`start_time must be a time as HH:MM, 24-hour (got "${raw}").`);
      fields.start_time = time;
    }
  }
  if (give("duration_minutes")) {
    const n = numberOf(input, "duration_minutes", { integer: true });
    if (n != null && (!Number.isInteger(n) || n < 5 || n > 4320)) {
      throw new ToolInputError("duration_minutes must be a whole number of minutes from 5 to 4320 (3 days).");
    }
    fields.duration_minutes = n;
  }
  if (give("capacity")) fields.capacity = capacityOf(input.capacity);
  if (give("distance_km")) {
    const raw = numberOf(input, "distance_km");
    // Rounded first: the column holds 2 decimals (9999.999 would be 10000).
    const n = raw == null ? null : Math.round(raw * 100) / 100;
    if (n != null && (n <= 0 || n >= 10_000)) throw new ToolInputError("distance_km must be more than 0 and under 10000.");
    fields.distance_km = n;
  }
  if (give("elevation_gain_m")) {
    const n = numberOf(input, "elevation_gain_m", { integer: true });
    if (n != null && (n < 0 || n > 100_000)) throw new ToolInputError("elevation_gain_m must be 0 or more (metres).");
    fields.elevation_gain_m = n == null ? null : Math.round(n);
  }
  if (give("registration_url")) {
    const raw = text(input, "registration_url", 500);
    if (raw == null) fields.registration_url = null;
    else {
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        throw new ToolInputError('registration_url must be a full https:// link (or null to use the site\'s own registration).');
      }
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new ToolInputError("registration_url must be an http(s) link.");
      }
      if (/(^|\.)yasrise\.run$/i.test(url.hostname)) {
        throw new ToolInputError(
          "registration_url is only for an external sign-up page. Leave it null: the event page has its own Register button.",
        );
      }
      fields.registration_url = url.toString();
    }
  }
  for (const key of ["meeting_point", "finish_point", "route_notes", "what_to_bring", "coach_tips"] as const) {
    if (give(key)) fields[key] = text(input, key, 500);
  }
  if (give("overview")) fields.overview = text(input, "overview", 2000);
  if (give("body")) fields.body = text(input, "body", 100_000) ?? "";
  if (give("gallery")) fields.gallery = galleryItems(input.gallery, "gallery");

  const out: EventInput = { fields };
  const removeRoute = input.remove_route === true || input.remove_route === "true";
  if (removeRoute && input.route_gpx_path) {
    throw new ToolInputError("Pass either route_gpx_path (a new route) or remove_route, not both.");
  }
  if (removeRoute) out.route = { remove: true };
  else if (input.route_gpx_path != null && input.route_gpx_path !== "") {
    const path = typeof input.route_gpx_path === "string" ? input.route_gpx_path.trim().replace(/^\/+/, "") : "";
    if (!ROUTE_PATH_RE.test(path)) {
      throw new ToolInputError('route_gpx_path must be the "routes/<id>.gpx" path of a GPX file uploaded in the chat.');
    }
    out.route = { path };
  }
  if (mode === "update") {
    if (give("add_to_gallery")) out.galleryAdd = galleryItems(input.add_to_gallery, "add_to_gallery");
    if (give("remove_from_gallery")) {
      const raw = input.remove_from_gallery;
      const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : null;
      if (!list) throw new ToolInputError('"remove_from_gallery" must be a list of gallery src paths.');
      out.galleryRemove = list.map((item, i) => {
        const src = typeof item === "string" ? toImageKitPath(item) : typeof item === "object" && item && typeof (item as { src?: unknown }).src === "string" ? toImageKitPath((item as { src: string }).src) : null;
        if (!src) throw new ToolInputError(`remove_from_gallery[${i}] must be the src path of a gallery item.`);
        return src;
      });
    }
    if (fields.gallery && (out.galleryAdd || out.galleryRemove)) {
      throw new ToolInputError("Pass either gallery (the full new list) or add_to_gallery/remove_from_gallery, not both.");
    }
  }
  return out;
}

/**
 * update_event's `changes`, from what models actually send: an object, the
 * same object as a JSON string, or (no `changes` at all) the event fields
 * put next to `slug` at the top level.
 */
export function updateChangesOf(input: Input): Input {
  let changes = input.changes;
  if (typeof changes === "string") {
    try {
      changes = JSON.parse(changes);
    } catch {
      throw new ToolInputError('"changes" must be an object of the fields to change, e.g. {"start_time": "08:00"}.');
    }
  }
  if (changes != null && (typeof changes !== "object" || Array.isArray(changes))) {
    throw new ToolInputError('"changes" must be an object of the fields to change, e.g. {"start_time": "08:00"}.');
  }
  // Fields put next to `slug` count too (merged, `changes` wins), so none
  // is dropped without a word.
  const topLevel: Input = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "slug" || key === "changes" || key === "apply_to_following_weeks") continue;
    topLevel[key] = value;
  }
  const merged = { ...topLevel, ...((changes ?? {}) as Input) };
  if (Object.keys(merged).length === 0) {
    throw new ToolInputError('No changes given: put the fields to change in "changes", e.g. {"start_time": "08:00"}.');
  }
  return merged;
}

/** The current gallery with update_event's add/remove edits applied. */
export function editedGallery(current: EventMedia[], add: EventMedia[] = [], remove: string[] = []): EventMedia[] {
  const drop = new Set(remove);
  const missing = remove.filter((src) => !current.some((m) => m.src === src));
  if (missing.length) {
    throw new ToolInputError(`Not in the gallery: ${missing.join(", ")}. Use the src paths get_event shows.`);
  }
  const kept = current.filter((m) => !drop.has(m.src));
  const seen = new Set(kept.map((m) => m.src));
  const added = add.filter((m) => !seen.has(m.src) && (seen.add(m.src), true));
  const next = [...kept, ...added];
  if (next.length > 40) throw new ToolInputError(`The gallery holds at most 40 items (this makes ${next.length}).`);
  return next;
}

/** A complete row for a new event: given fields + the column defaults. */
export function draftOf(fields: EventInput["fields"]): EventDraft {
  return {
    title: String(fields.title ?? ""),
    slug: String(fields.slug ?? ""),
    excerpt: String(fields.excerpt ?? ""),
    cover: String(fields.cover ?? ""),
    event_date: String(fields.event_date ?? ""),
    end_date: (fields.end_date as string | null) ?? null,
    location: String(fields.location ?? ""),
    city: String(fields.city ?? ""),
    category: String(fields.category ?? ""),
    registration_url: (fields.registration_url as string | null) ?? null,
    recurrence: fields.recurrence === "weekly" ? "weekly" : null,
    start_time: (fields.start_time as string | null) ?? null,
    duration_minutes: (fields.duration_minutes as number | null) ?? null,
    meeting_point: (fields.meeting_point as string | null) ?? null,
    finish_point: (fields.finish_point as string | null) ?? null,
    capacity: (fields.capacity as number | null) ?? null,
    distance_km: (fields.distance_km as number | null) ?? null,
    elevation_gain_m: (fields.elevation_gain_m as number | null) ?? null,
    route_notes: (fields.route_notes as string | null) ?? null,
    what_to_bring: (fields.what_to_bring as string | null) ?? null,
    coach_tips: (fields.coach_tips as string | null) ?? null,
    overview: (fields.overview as string | null) ?? null,
    gallery: (fields.gallery as EventMedia[] | undefined) ?? [],
    body: String(fields.body ?? ""),
  };
}

/** A DB events row in the draft's shape (time "07:45:00" → "07:45", numeric strings → numbers). */
export function draftFromRow(row: Record<string, unknown>): EventDraft {
  const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
  return {
    ...draftOf({
      ...row,
      start_time: typeof row.start_time === "string" ? normalizeTime(row.start_time) : null,
      gallery: normalizeEventGallery(row.gallery),
    }),
    duration_minutes: num(row.duration_minutes),
    capacity: num(row.capacity),
    distance_km: num(row.distance_km),
    elevation_gain_m: num(row.elevation_gain_m),
    body: typeof row.body === "string" ? row.body : "",
  };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "5 December 2026" / "December 5, 2026" in a line → YYYY-MM-DD, else null. */
function dateInText(line: string): string | null {
  const m =
    line.match(/(\d{1,2})(?:st|nd|rd|th)?\.?\s+([A-Za-zä]+)\s+(\d{4})/) ??
    line.match(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (!m) return null;
  const [day, month, year] = /^\d/.test(m[1]) ? [m[1], m[2], m[3]] : [m[2], m[1], m[3]];
  const index = MONTHS.findIndex((name) => name.startsWith(month.toLowerCase().slice(0, 3)));
  if (index < 0) return null;
  const iso = `${year}-${String(index + 1).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
  return validDate(iso) ? iso : null;
}

/** **HH:MM** times of the body's timeline list items. */
function timelineTimes(body: string): string[] {
  return [...body.matchAll(/^\s*[-*]\s+\*\*(\d{1,2}[:.]\d{2})\*\*/gm)].map((m) => normalizeTime(m[1]) ?? m[1]);
}

/**
 * What is worth fixing on an event, though it saves. Each line is written
 * for the admin and the model alike. `today` is the Berlin date (YYYY-MM-DD).
 */
export function eventIssues(event: EventDraft, { today, isNew = false }: { today: string; isNew?: boolean }): string[] {
  const issues: string[] = [];
  if (isNew && event.event_date && event.event_date < today) issues.push(`The date (${event.event_date}) is in the past.`);
  if (!event.start_time) issues.push("No start time: the at-a-glance box and the calendar file show none.");
  if (!event.meeting_point) issues.push("No meeting point.");
  if (!event.duration_minutes) issues.push("No duration.");
  if (!event.overview) issues.push("No overview: the 2–3 lines under the at-a-glance icons are empty.");
  const body = event.body.trim();
  if (!body) issues.push('No "Explore the details" body.');
  else {
    const leftovers = BODY_TEMPLATE_PLACEHOLDERS.filter((p) => body.includes(p.trim()));
    if (leftovers.length) issues.push(`The body still has template placeholders (${leftovers.map((p) => `"${p.trim()}"`).join(", ")}).`);
    const firstLine = body.split("\n")[0];
    if (firstLine.startsWith("### ")) {
      const kickerDate = dateInText(firstLine);
      if (kickerDate && event.recurrence === "weekly") {
        issues.push("Weekly run: every week shares this body, so leave the date out of its first line.");
      } else if (kickerDate && event.event_date && kickerDate !== event.event_date) {
        issues.push(`The body's first line says ${kickerDate}, but the event date is ${event.event_date}.`);
      }
    }
    const times = timelineTimes(body);
    if (event.start_time && times.length && !times.includes(event.start_time)) {
      issues.push(`The start time ${event.start_time} isn't in the "Meet & move" timeline (${times.join(", ")}).`);
    }
  }
  const noPoster = event.gallery.filter((m) => m.type === "video" && !m.poster).length;
  if (noPoster) {
    issues.push(`${noPoster} gallery video${noPoster > 1 ? "s have" : " has"} no poster image (the gallery card needs a still).`);
  }
  if (event.excerpt.length > 180) issues.push(`The excerpt is long for a tagline (${event.excerpt.length} characters; aim for under 160).`);
  if (event.overview && event.overview.split("\n").filter((l) => l.trim()).length > 3) {
    issues.push("The overview has more than 3 lines; keep it to 2–3 short ones.");
  }
  if (event.registration_url) {
    // It adds a "Join with Strava" button next to the site's own Register
    // button (src/components/event-actions.tsx), whatever the link.
    let host = "";
    try {
      host = new URL(event.registration_url).hostname;
    } catch {
      // not a URL: the format check refuses it on save
    }
    if (!/(^|\.)strava\.com$/.test(host)) {
      issues.push(
        `The extra sign-up button is labelled “Join with Strava”, but registration_url goes to ${host || "a non-link"}.`,
      );
    }
  }
  if (event.recurrence === "weekly" && event.slug && event.event_date) {
    const suffix = `-${event.event_date.replaceAll("-", "")}`;
    if (!event.slug.endsWith(suffix)) {
      issues.push(`Weekly runs use slugs ending in the date (e.g. ${event.slug.replace(/-\d{8}$/, "")}${suffix}).`);
    }
  }
  if (event.finish_point && event.meeting_point && event.finish_point.trim() === event.meeting_point.trim()) {
    issues.push("The finish point is the meeting point: leave finish_point empty instead.");
  }
  return issues;
}
