import { revalidatePath } from "next/cache";

import type { Admin } from "@/db/access";
import { createEvent, deleteEvent, eventPeople as peopleOf, getEvent, listEvents, updateEvent } from "@/db/events";
import { addSeat, emailsOf, memberList, namesOf, removeSeat, seats } from "@/db/members";
import { addScoreAction, adminAdjustPoints, communityStats, leaderboard, scoreActions, updateScoreAction } from "@/db/points";
import { participantCounts, promoteWaitlist } from "@/db/registrations";
import { dbErrorMessage, orElse, type ActionResult } from "@/lib/action-result";
import {
  adminCancelRegistration,
  adminCheckIn,
  adminRegisterMember,
  adminSetRegistrationStatus,
  adminUndoCheckIn,
} from "@/lib/actions/participants-admin";
import { EVENT_CATEGORIES, type EventMedia } from "@/lib/content-shared";
import { notifyPromotions } from "@/lib/event-emails";
import * as newsletter from "@/lib/newsletter";
import { renderNewsletterHtml, withoutUnsubscribePlaceholder } from "@/lib/newsletter-template";
import { ToolInputError } from "@/lib/agent/errors";
import {
  EVENT_DB_ERRORS,
  REQUIRED_EVENT_FIELDS,
  draftFromRow,
  draftOf,
  editedGallery,
  eventIssues,
  normalizeEventInput,
  normalizeTime,
  slugify,
  updateChangesOf,
  validDate,
  type EventInput,
} from "@/lib/agent/event-input";
import { missingMedia } from "@/lib/agent/media-check";
import {
  EVENT_FIELD_LABELS,
  eventDateLabel,
  type ChangePreview,
  type EventDraft,
  type EventFieldKey,
  type FieldChange,
  type RoutePreview,
} from "@/lib/agent/event-preview";
import type { LoopTool } from "@/lib/agent/loop";
import { eventPeople, matchMembers, memberHit, memberSearchWords } from "@/lib/agent/people";
import { compareMembers } from "@/lib/members";
import { addDays, berlinToday, buildParticipants, displayName } from "@/lib/participants";
import { applyToFollowingWeeks, isSharedColumn, openWeeklyDates } from "@/lib/event-series";
import { loadGpxRoute } from "@/lib/event-route";
import { loopToolOf } from "@/lib/agent/bind";
import { contentTools } from "@/lib/agent/tools-content";
import { mailTools } from "@/lib/agent/tools-mail";
import { eventFolder } from "@/lib/media-folders";
import { fileUploads, removeMoved } from "@/lib/media-library";

export { ToolInputError };

/**
 * Tools for the admin Agent. They ask src/db as the admin in their context,
 * who comes from requireAdmin() in the Agent's action.
 *
 * `mutates: true` tools never run on the model's say-so alone: the agent
 * loop pauses and the admin confirms each call in the UI (see agent action).
 * Read-only tools run immediately.
 */

type Input = Record<string, unknown>;

/** JSON-schema tool declaration (provider-neutral). */
export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface AgentTool {
  definition: ToolDefinition;
  mutates: boolean;
  /** One line shown on the approval card (may look up names for ids). */
  summarize: (input: Input, ctx: ToolContext) => string | Promise<string>;
  /** Mutating tools: check the call and build its approval card (see LoopTool.prepare). */
  prepare?: (input: Input, ctx: ToolContext) => Promise<{ summary: string; preview?: ChangePreview }>;
  run: (input: Input, ctx: ToolContext) => Promise<unknown>;
}

export interface ToolContext {
  /** The calling admin's seat (for "don't remove yourself"). */
  seatId: string;
  /** The calling admin: what src/db asks for, and recorded in the audit columns. */
  admin: Admin;
}

// ---------------------------------------------------------------------------
// input helpers
// ---------------------------------------------------------------------------

function str(input: Input, key: string, max = 500, required = false): string | undefined {
  const value = input[key];
  if (value == null || value === "") {
    if (required) throw new ToolInputError(`"${key}" is required.`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`"${key}" must be a string.`);
  return value.trim().slice(0, max);
}

function num(input: Input, key: string): number | undefined {
  const value = input[key];
  if (value == null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) throw new ToolInputError(`"${key}" must be a number.`);
  return n;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ledger-only score action for manual adjustments (0014): each entry carries
 * its own points, so its menu row (points, active flag) means nothing.
 */
const ADMIN_ADJUSTMENT = "admin_adjustment";

/** Runs a query. A database error is logged; the model gets a human sentence, never the raw one. */
async function tried<T>(what: string, work: Promise<T>, overrides?: Record<string, string>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    console.error(`agent ${what} failed:`, error);
    throw new ToolInputError(dbErrorMessage(error, overrides));
  }
}

/** `member_id` from find_members (profile id = auth user id). */
function memberIdOf(input: Input): string {
  const id = str(input, "member_id", 100, true)!;
  if (!UUID_RE.test(id)) throw new ToolInputError('"member_id" must be a member id from find_members.');
  return id;
}

/** A manual point adjustment: a non-zero whole number, at most ±10000. */
function adjustmentPointsOf(input: Input): number {
  const n = num(input, "points");
  if (n == null || !Number.isInteger(n) || n === 0 || Math.abs(n) > 10_000) {
    throw new ToolInputError("points must be a whole number from -10000 to 10000, and not 0.");
  }
  return n;
}

/** The reason the member sees next to a manual adjustment (1–300 characters). */
function adjustmentReasonOf(input: Input): string {
  const reason = str(input, "reason", 2000, true)!;
  if (!reason) throw new ToolInputError('"reason" is required.');
  if (reason.length > 300) {
    throw new ToolInputError(`reason must be at most 300 characters (it has ${reason.length}).`);
  }
  return reason;
}

/** Approval-card label for a member id: their name, so the admin can check it. */
async function memberLabel(as: Admin, id: unknown): Promise<string> {
  if (typeof id !== "string" || !UUID_RE.test(id)) return `member "${String(id ?? "")}"`;
  const member = (await namesOf(as, [id])).get(id);
  if (!member) return `unknown member ${id}`;
  return member.first_name || member.last_name ? displayName(member) : `${displayName(member)} (${id.slice(0, 8)})`;
}

/** Approval-card label for an event slug: its title and date. */
async function eventLabel(slug: unknown): Promise<string> {
  if (typeof slug !== "string" || !slug) return "an unknown event";
  const [event] = await listEvents({ slugs: [slug] });
  return event ? `“${event.title}” (${event.event_date})` : `unknown event ${slug}`;
}

/** Event + member of a participant tool call, validated and resolved. */
async function participantTarget(input: Input): Promise<{ eventId: string; memberId: string }> {
  const memberId = memberIdOf(input);
  const { id } = await eventIdBySlug(str(input, "slug", 200, true)!);
  return { eventId: id, memberId };
}

/**
 * The participant tools run the admin server actions
 * (src/lib/actions/participants-admin.ts): same rules, wording, revalidation
 * and promotion emails as the event page. Each re-checks requireAdmin() (the
 * same request as the Agent's own check) and records that admin in the
 * audit columns. A refusal goes back to the model as a readable error.
 */
function actionOutcome(result: ActionResult): { done: string } {
  if (!result.ok) throw new ToolInputError(result.error);
  return { done: result.message ?? "Done." };
}

/**
 * After an event's capacity may have grown: move waitlisted members into
 * free spots and email the ones who got in. Returns how many moved up.
 */
async function promoteWaitlists(as: Admin, eventIds: readonly string[]): Promise<number> {
  let total = 0;
  for (const id of eventIds) {
    const moved = await orElse(promoteWaitlist(as, id), 0, "agent promoteWaitlist");
    if (moved > 0) {
      total += moved;
      await notifyPromotions(id);
    }
  }
  return total;
}

function revalidateMemberPaths(memberId: string) {
  for (const path of ["/admin/members", `/admin/members/${memberId}`, "/admin", "/", "/community"]) {
    revalidatePath(path);
  }
}

function revalidateEventPaths(slug?: string) {
  for (const path of ["/", "/events", "/events/all", "/events/past", "/admin/events"]) {
    revalidatePath(path);
  }
  if (slug) {
    revalidatePath(`/events/${slug}`);
    revalidatePath(`/events/${slug}/calendar.ics`);
  }
}

async function eventIdBySlug(slug: string): Promise<{ id: string; slug: string }> {
  const [event] = await listEvents({ slugs: [slug] });
  if (!event) throw new ToolInputError(`No event with slug "${slug}". Use list_events to find it.`);
  return event;
}

const obj = (
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

// ---------------------------------------------------------------------------
// events: schema, lookups, checks and previews
// ---------------------------------------------------------------------------

const nullable = (type: string, extra: Record<string, unknown> = {}) => ({ type: [type, "null"], ...extra });

const GALLERY_ITEM = {
  type: "object",
  properties: {
    src: { type: "string", description: "Media library path of the photo or video, e.g. /YRC/Events/IMG_1.jpg" },
    type: { type: "string", enum: ["image", "video"] },
    poster: { type: "string", description: "Videos: media library path of a still (the poster from the attachment list)" },
    alt: { type: "string", description: "Short description for screen readers" },
  },
  required: ["src"],
  additionalProperties: false,
};

/** Event fields shared by create/update (see src/lib/agent/event-input.ts for the rules). */
const EVENT_FIELD_SCHEMA = {
  title: { type: "string", description: 'Event name as shown on the site, e.g. "Sunday Long Run"' },
  slug: {
    type: "string",
    description: "URL slug: lowercase a-z, 0-9 and dashes. Weekly runs end in -YYYYMMDD of their date.",
  },
  excerpt: { type: "string", description: "Tagline: one sentence (under 160 characters) for cards and under the title" },
  cover: {
    type: "string",
    description: "Media library path of a photo (not a video), e.g. /YRC/Events/IMG_1.jpg. Prefer a landscape shot.",
  },
  event_date: { type: "string", description: "YYYY-MM-DD (Europe/Berlin)" },
  end_date: nullable("string", { description: "YYYY-MM-DD, only for multi-day events" }),
  location: { type: "string", description: 'Venue or area, e.g. "Englischer Garten, Chinese Tower"' },
  city: { type: "string" },
  category: { type: "string", enum: [...EVENT_CATEGORIES] },
  registration_url: nullable("string", {
    description:
      'The event\'s Strava club event link (strava.com/clubs/…/group_events/…): adds a "Join with Strava" button next to the site\'s own Register button (which always stays), and members with Strava sync on who join there are added to the list. Leave it out when there is none.',
  }),
  // A plain string enum: some providers refuse null inside enum.
  recurrence: {
    type: "string",
    enum: ["weekly", "none"],
    description: '"weekly" for a weekly run (the site keeps the next 6 weeks open), "none" for a one-off',
  },
  start_time: nullable("string", { description: "HH:MM, 24-hour, Berlin time: when the session starts moving" }),
  duration_minutes: nullable("integer", { description: "Session length in minutes (5–4320)" }),
  meeting_point: nullable("string", {
    description: "Where to meet. Several places: one per line (e.g. a train meet and a car meet).",
  }),
  finish_point: nullable("string", { description: "Only when it differs from the meeting point" }),
  capacity: nullable("integer", {
    description:
      "Confirmed spots, 1–10000; null = unlimited. When full, new sign-ups join the waitlist; raising it moves the first people on the waitlist up (they're emailed).",
  }),
  distance_km: nullable("number"),
  elevation_gain_m: nullable("integer"),
  route_notes: nullable("string", { description: "Route brief card: surface, loops, hills (≤ 500 characters)" }),
  what_to_bring: nullable("string", { description: "Kit brief card (≤ 500 characters)" }),
  coach_tips: nullable("string", { description: "Coach tips brief card (≤ 500 characters)" }),
  overview: nullable("string", {
    description:
      "2–3 short Markdown lines under the at-a-glance icons: what, when, how far, where to meet. **Bold** the key facts.",
  }),
  gallery: {
    type: "array",
    description: "The full list of gallery media (order = display order). Videos need a poster.",
    items: GALLERY_ITEM,
  },
  body: {
    type: "string",
    description: '"Explore the details" in Markdown, following the event body template in your instructions.',
  },
  route_gpx_path: {
    type: "string",
    description: 'The "routes/<id>.gpx" path of a GPX the admin attached: shows the route map (and fills the distance if not given).',
  },
  remove_route: { type: "boolean", description: "true removes the event's route map" },
} as const;

type EventRow = Record<string, unknown> & { id: string; slug: string; title: string; event_date: string };

async function eventRow(slug: string): Promise<EventRow> {
  const event = await tried("event lookup", getEvent({ slug }));
  if (!event) throw new ToolInputError(`No event with slug "${slug}". Use list_events (with search) to find it.`);
  return { ...event };
}

/** Refuses a slug another event already has, with a free suggestion. */
async function assertSlugFree(slug: string, eventDate: string | undefined, exceptId?: string): Promise<void> {
  const taken = async (s: string) => (await tried("slug check", listEvents({ slugs: [s] }))).some((event) => event.id !== exceptId);
  if (!(await taken(slug))) return;
  const dated = eventDate && !/-\d{8}$/.test(slug) ? `${slug}-${eventDate.replaceAll("-", "")}` : null;
  // A dated slug keeps its date last (weekly copies are "<base>-YYYYMMDD").
  const second = /-\d{8}$/.test(slug) ? slug.replace(/(-\d{8})$/, "-2$1") : `${slug}-2`;
  const suggestion = dated && !(await taken(dated)) ? dated : second;
  throw new ToolInputError(`The slug "${slug}" is already used by another event. Use another one, e.g. "${suggestion}".`);
}

/**
 * A weekly run starting in the past would make a row for every week up to
 * today (maintain_event_lifecycle fills the gap), so it must start today
 * or later.
 */
function assertWeeklyStart(date: string) {
  if (date < berlinToday()) {
    throw new ToolInputError(
      `A weekly run can't start in the past (${date}): every week from then to today would be created. Start it on the next upcoming date.`,
    );
  }
}

/**
 * A new weekly run gets its series from its slug ("<base>-YYYYMMDD" →
 * "<base>"); a base another series has would merge the two.
 */
async function assertNewSeries(slug: string) {
  const base = slug.replace(/-\d{8}$/, "");
  const [week] = await tried("series check", listEvents({ series: base, limit: 1 }));
  if (week) {
    throw new ToolInputError(
      `There's already a weekly series “${base}” (e.g. /events/${week.slug}): change it with update_event, or give this run another slug before the date.`,
    );
  }
}

/** Refuses cover/gallery paths that aren't in the media library (made-up or mistyped). */
async function assertMediaExists(cover: unknown, gallery: readonly EventMedia[] = []) {
  const paths = [
    ...(typeof cover === "string" ? [cover] : []),
    ...gallery.flatMap((m) => [m.src, ...(m.poster ? [m.poster] : [])]),
  ];
  const missing = await missingMedia(paths);
  if (missing.length) {
    throw new ToolInputError(
      `Not found in the media library: ${missing.join(", ")}. Use only paths from the attached files or from get_event; never make one up.`,
    );
  }
}

/** true / false from what models send ("false", "no"); undefined when not given. */
function flagOf(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return undefined;
  const word = value.trim().toLowerCase();
  if (["true", "yes", "1"].includes(word)) return true;
  if (["false", "no", "0"].includes(word)) return false;
  return undefined;
}

/**
 * The newest week of a weekly run comes back within 15 minutes when the
 * week before it is weekly (maintain_event_lifecycle copies that week
 * forward again), so deleting it alone doesn't stick.
 */
async function assertDeleteSticks(row: EventRow) {
  if (!row.series_slug) return;
  const [newest, previous] = await tried("series lookup", listEvents({ series: row.series_slug as string, newestFirst: true, limit: 2 }));
  if (newest?.id === row.id && previous?.recurrence === "weekly") {
    throw new ToolInputError(
      `“${row.title}” is the newest week of its weekly run, so the site would add it back within 15 minutes. To end the run, first set recurrence to "none" on the last week to keep (update_event; it reaches the later weeks too), then delete the weeks after it.`,
    );
  }
}

/** Later upcoming weeks of the event's weekly series (what apply_to_following_weeks reaches). */
async function laterWeeks(row: EventRow): Promise<string[]> {
  if (!row.series_slug) return [];
  const weeks = listEvents({ series: row.series_slug as string, past: false, after: row.event_date });
  return (await orElse(weeks, [], "agent later weeks lookup")).map((week) => week.slug);
}

/** Route columns for a GPX uploaded in the chat (or removing the route). */
async function routeColumns(
  route: EventInput["route"],
  fillDistance: boolean,
): Promise<{ columns: Record<string, unknown>; preview?: RoutePreview }> {
  if (!route) return { columns: {} };
  if ("remove" in route) return { columns: { route_gpx_path: null, route_line: null }, preview: { action: "remove" } };
  const stored = await loadGpxRoute(route.path);
  if (!stored) throw new ToolInputError(`There's no readable GPX at ${route.path}. Ask the admin to attach the .gpx again.`);
  return {
    columns: {
      route_gpx_path: stored.path,
      route_line: stored.line,
      ...(fillDistance && stored.km ? { distance_km: stored.km } : {}),
    },
    preview: { action: "set", km: stored.km, points: stored.line.length },
  };
}

const canonical = (value: unknown) =>
  typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : value == null ? null : value;
const sameValue = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const fieldLabel = (field: string) => EVENT_FIELD_LABELS[field as EventFieldKey] ?? field;

/** An update_event call, checked against the event as it is now. */
async function planUpdate(input: Input) {
  const row = await eventRow(str(input, "slug", 200, true)!);
  const { fields, route, galleryAdd, galleryRemove } = normalizeEventInput(updateChangesOf(input), "update");
  const before = draftFromRow(row);
  if (galleryAdd || galleryRemove) fields.gallery = editedGallery(before.gallery, galleryAdd, galleryRemove);

  // A moved event keeps its length: the end date moves with the start.
  if (fields.event_date && fields.event_date !== before.event_date && !("end_date" in fields) && before.end_date) {
    const days = Math.round((Date.parse(before.end_date) - Date.parse(before.event_date)) / 86_400_000);
    fields.end_date = days > 0 ? addDays(fields.event_date as string, days) : null;
  }
  const eventDate = (fields.event_date as string | undefined) ?? before.event_date;
  const endDate = "end_date" in fields ? (fields.end_date as string | null) : before.end_date;
  if (endDate && endDate < eventDate) {
    throw new ToolInputError(`end_date (${endDate}) can't be before the event date (${eventDate}).`);
  }
  if (endDate && endDate === eventDate) fields.end_date = null;
  if (fields.slug && fields.slug !== row.slug) await assertSlugFree(fields.slug as string, eventDate, row.id);

  const changes: FieldChange[] = [];
  const write: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    const old = (before as unknown as Record<string, unknown>)[key];
    if (sameValue(old, value)) continue;
    changes.push({ field: key as EventFieldKey, before: old, after: value });
    write[key] = value;
  }
  const { columns, preview: routePreview } = await routeColumns(
    route,
    !("distance_km" in fields) && before.distance_km == null,
  );
  if (routePreview && !(routePreview.action === "remove" && !row.route_gpx_path)) {
    Object.assign(write, columns);
    changes.push({
      field: "route",
      before: row.route_gpx_path ? "a GPX route" : null,
      after: routePreview.action === "set" ? `new GPX route${routePreview.km ? ` (${routePreview.km} km)` : ""}` : null,
    });
    if (columns.distance_km != null) changes.push({ field: "distance_km", before: before.distance_km, after: columns.distance_km });
  }
  if (changes.length === 0) {
    throw new ToolInputError(`Nothing would change: “${row.title}” already has these values (see get_event).`);
  }
  const after = { ...before, ...write } as EventDraft;
  if (write.recurrence === "weekly") {
    assertWeeklyStart(after.event_date);
    // Outside a series, it gets one named after its slug (the 0012 trigger).
    if (!row.series_slug) await assertNewSeries(after.slug);
  }
  const added = "gallery" in write ? after.gallery.filter((m) => !before.gallery.some((b) => b.src === m.src)) : [];
  await assertMediaExists("cover" in write ? write.cover : undefined, added);
  // Dates moved: is_past follows (the nightly job only ever sets it).
  const over = (after.end_date ?? after.event_date) < berlinToday();
  const dated = "event_date" in write || "end_date" in write;
  // Weekly runs: the changed shared fields go to the later weeks, unless
  // the admin edits a week that is over (adding its photos, say): that
  // stays on that week unless asked for. "Later" counts from the week's
  // new date, as applyToFollowingWeeks does after the update.
  const flag = flagOf(input.apply_to_following_weeks);
  const shared = Object.keys(write).some(isSharedColumn);
  const isOver = dated ? over : row.is_past === true;
  const following =
    flag === false || !shared || (flag !== true && isOver) ? [] : await laterWeeks({ ...row, event_date: after.event_date });
  return { row, before, after, changes, write, routePreview, following, isPast: dated ? over : undefined };
}

/** A duplicate_event call, checked: the source, a free new slug, the shifted end date. */
async function planDuplicate(input: Input) {
  const source = await eventRow(str(input, "slug", 200, true)!);
  const rawSlug = str(input, "new_slug", 200, true)!.toLowerCase().replace(/[\s_]+/g, "-");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawSlug)) {
    throw new ToolInputError(`new_slug may only contain a-z, 0-9 and single dashes (e.g. "${slugify(rawSlug)}").`);
  }
  const date = str(input, "new_event_date", 10, true)!;
  if (!validDate(date)) throw new ToolInputError("new_event_date must be a date as YYYY-MM-DD.");
  await assertSlugFree(rawSlug, date);
  // A copy is a one-off unless asked for (a weekly run repeats by itself).
  const weekly = flagOf(input.weekly) === true;
  if (weekly) {
    assertWeeklyStart(date);
    await assertNewSeries(rawSlug);
  }
  const end = source.end_date as string | null;
  const shift = end ? Math.round((Date.parse(end) - Date.parse(source.event_date)) / 86_400_000) : null;
  const endDate = shift == null || shift <= 0 ? null : addDays(date, shift);
  const title = str(input, "new_title", 200) ?? source.title;
  return { source, slug: rawSlug, date, endDate, title, weekly };
}

// ---------------------------------------------------------------------------
// tools
// ---------------------------------------------------------------------------

const tools: AgentTool[] = [
  // ----- events (read) -----
  {
    mutates: false,
    definition: {
      name: "list_events",
      description:
        "List events (soonest first for upcoming, newest first for past) with slug, title, dates, start time, city, category, recurrence, capacity (\"unlimited\" or a number of spots) and how many are confirmed / waitlisted. Use `search` to find an event by words of its title.",
      input_schema: obj({
        scope: { type: "string", enum: ["upcoming", "past", "all"], description: "Default upcoming" },
        search: { type: "string", description: 'Words of the title, e.g. "trail" or "long run"' },
        limit: { type: "integer", description: "Max rows, default 25" },
      }),
    },
    summarize: () => "List events",
    run: async (input, ctx) => {
      const scope = input.scope === "past" || input.scope === "all" ? input.scope : "upcoming";
      const words = (str(input, "search", 100) ?? "").replace(/[%,()*\\]/g, " ").toLowerCase().split(/\s+/).filter((w) => w.length > 1);
      const events = await tried("list_events", listEvents({ past: scope === "all" ? undefined : scope === "past", newestFirst: scope === "past" }));
      const rows = events
        .filter((event) => words.every((word) => event.title.toLowerCase().includes(word)))
        .slice(0, Math.min(Number(input.limit) || 25, 100));
      const found = rows.length ? await orElse(participantCounts(ctx.admin, rows.map((e) => e.id)), [], "agent list_events counts") : [];
      const counts = new Map(found.map((c) => [c.event_id, c]));
      return rows.map(({ id, capacity, start_time, ...event }) => ({
        slug: event.slug,
        title: event.title,
        event_date: event.event_date,
        end_date: event.end_date,
        city: event.city,
        category: event.category,
        is_past: event.is_past,
        recurrence: event.recurrence,
        registration_url: event.registration_url,
        start_time: typeof start_time === "string" ? normalizeTime(start_time) : null,
        capacity: capacity ?? "unlimited",
        confirmed: counts.get(id)?.registered ?? 0,
        waitlisted: counts.get(id)?.waitlisted ?? 0,
      }));
    },
  },
  {
    mutates: false,
    definition: {
      name: "get_event",
      description:
        "Full details of one event: every field incl. overview, gallery and body, whether it has a GPX route, later weeks of its weekly series, and `issues`: things worth fixing on it (missing brief fields, template leftovers, videos without posters, mismatched dates/times). Read it before proposing changes.",
      input_schema: obj({ slug: { type: "string" } }, ["slug"]),
    },
    summarize: (i) => `Read event ${i.slug}`,
    run: async (input) => {
      const row = await eventRow(str(input, "slug", 200, true)!);
      const { route_line, ...rest } = row;
      const draft = draftFromRow(row);
      return {
        // First, so a long body cut off at the size limit never hides it.
        issues: eventIssues(draft, { today: berlinToday() }),
        ...rest,
        start_time: draft.start_time,
        gallery: draft.gallery,
        date_label: eventDateLabel(draft.event_date, draft.end_date),
        url: `/events/${row.slug}`,
        admin_url: `/admin/events/${row.id}`,
        has_route: Array.isArray(route_line) && route_line.length > 1,
        later_weeks_in_series: await laterWeeks(row),
      };
    },
  },
  {
    mutates: false,
    definition: {
      name: "list_event_people",
      description:
        "Who registered for an event and who checked in, with counts: `registered` (everyone signed up, with status confirmed/waitlisted), `checked_in` (everyone who checked in; manual = by an admin, else QR; walk_in = without registering), plus capacity, spots left, `confirmed`, `waitlisted` (in order, with position) and `walk_ins`. Each person has a member_id for the participant tools. `at` is an ISO timestamp (UTC).",
      input_schema: obj({ slug: { type: "string" } }, ["slug"]),
    },
    summarize: (i) => `List people for ${i.slug}`,
    run: async (input, ctx) => {
      const slug = str(input, "slug", 200, true)!;
      const [event] = await tried("list_event_people", listEvents({ slugs: [slug] }));
      if (!event) throw new ToolInputError(`No event with slug "${slug}". Use list_events to find it.`);
      const { registrations, attendance } = await tried("list_event_people", peopleOf(ctx.admin, event.id));
      const ids = [...new Set([...registrations, ...attendance].map((r) => r.profile_id))];
      const emails = await tried("list_event_people", emailsOf(ctx.admin, ids));
      return eventPeople(event, buildParticipants(registrations, attendance, emails));
    },
  },

  // ----- events (write) -----
  {
    mutates: true,
    definition: {
      name: "create_event",
      description:
        "Create a new event (with its QR check-in token). The admin sees your call as a draft of the event page and confirms or asks for changes, so fill in everything you know: the brief fields, overview, gallery and a body following the template. Required: title, slug, excerpt, cover, event_date, location, city, category. Never invent facts; ask for required ones you don't have.",
      input_schema: obj(EVENT_FIELD_SCHEMA, [...REQUIRED_EVENT_FIELDS]),
    },
    summarize: (i) => `Create event "${i.title}" on ${i.event_date} (${i.slug})`,
    prepare: async (input) => {
      const { fields, route } = normalizeEventInput(input, "create");
      await assertSlugFree(fields.slug as string, fields.event_date as string);
      if (fields.recurrence === "weekly") {
        assertWeeklyStart(fields.event_date as string);
        await assertNewSeries(fields.slug as string);
      }
      await assertMediaExists(fields.cover, (fields.gallery as EventMedia[] | undefined) ?? []);
      const { columns, preview: routePreview } = await routeColumns(route, fields.distance_km == null);
      const draft = draftOf({ ...fields, ...(columns.distance_km != null ? { distance_km: columns.distance_km as number } : {}) });
      const dateLabel = eventDateLabel(draft.event_date, draft.end_date);
      return {
        summary: `Create event “${draft.title}” on ${dateLabel} (/events/${draft.slug})`,
        preview: {
          kind: "event-create",
          draft,
          dateLabel,
          ...(routePreview ? { route: routePreview } : {}),
          issues: eventIssues(draft, { today: berlinToday(), isNew: true }),
        },
      };
    },
    run: async (input, ctx) => {
      const normalized = normalizeEventInput(input, "create");
      const { route } = normalized;
      if (normalized.fields.recurrence === "weekly") assertWeeklyStart(normalized.fields.event_date as string);
      const { columns } = await routeColumns(route, normalized.fields.distance_km == null);
      // Photos and videos from the chat move into the event's own folder.
      const filed = await fileUploads(normalized.fields, eventFolder(normalized.fields.slug as string));
      const fields = filed.fields;
      // An event that is already over (added for its photos) is past right
      // away, as the cron would mark it (0012: today > coalesce(end, date)).
      const lastDay = (fields.end_date as string | null | undefined) ?? (fields.event_date as string);
      const row = { body: "", ...fields, ...columns, is_past: lastDay < berlinToday() };
      const created = await tried("create_event", createEvent(ctx.admin, row), EVENT_DB_ERRORS);
      await removeMoved(filed.moved);
      if (fields.recurrence === "weekly") await openWeeklyDates(ctx.admin);
      revalidateEventPaths(created.slug);
      return {
        created: created.slug,
        url: `/events/${created.slug}`,
        admin_url: `/admin/events/${created.id}`,
        ...(Object.keys(filed.moved).length ? { media_filed: filed.moved } : {}),
      };
    },
  },
  {
    mutates: true,
    definition: {
      name: "update_event",
      description:
        "Change fields of an existing event: read it with get_event first, then pass only the fields to change in `changes`. The admin sees a before/after card and confirms or asks for changes. Gallery: add_to_gallery / remove_from_gallery edit it in place (or `gallery` replaces it whole). A new event_date moves end_date with it (same length) unless end_date is given too. Raising `capacity` moves people up from the waitlist automatically (they're emailed); lowering it never removes anyone. Weekly runs: the changed fields also go to the later upcoming weeks (only those fields), unless apply_to_following_weeks is false; a week that is over keeps its change to itself unless apply_to_following_weeks is true.",
      input_schema: obj(
        {
          slug: { type: "string", description: "Current slug of the event" },
          changes: {
            type: "object",
            properties: {
              ...EVENT_FIELD_SCHEMA,
              add_to_gallery: { type: "array", description: "Media to append to the gallery", items: GALLERY_ITEM },
              remove_from_gallery: {
                type: "array",
                description: "src paths of gallery items to remove",
                items: { type: "string" },
              },
            },
            additionalProperties: false,
          },
          apply_to_following_weeks: {
            type: "boolean",
            description:
              "Weekly runs only: also copy the changed fields to the later upcoming weeks of the series (default: true for an upcoming week, false for one that is over). Their dates, slugs and registrations never change.",
          },
        },
        ["slug", "changes"],
      ),
    },
    summarize: (i) => {
      let fields = "";
      try {
        fields = Object.keys(updateChangesOf(i)).join(", ");
      } catch {
        // no readable changes: the slug alone
      }
      return `Update event ${i.slug}${fields ? `: ${fields}` : ""}`;
    },
    prepare: async (input) => {
      const { row, before, after, changes, routePreview, following } = await planUpdate(input);
      const dateLabel = eventDateLabel(before.event_date, before.end_date);
      const weeks = following.length ? ` (and ${following.length} later week${following.length === 1 ? "" : "s"})` : "";
      return {
        summary: `Update “${row.title}” (${dateLabel})${weeks}: ${changes.map((c) => fieldLabel(c.field).toLowerCase()).join(", ")}`,
        preview: {
          kind: "event-update",
          slug: row.slug,
          title: row.title,
          dateLabel,
          cover: before.cover,
          changes,
          ...(routePreview ? { route: routePreview } : {}),
          following,
          issues: eventIssues(after, { today: berlinToday() }),
        },
      };
    },
    run: async (input, ctx) => {
      const plan = await planUpdate(input);
      const { row } = plan;
      // New photos and videos from the chat move into the event's own folder.
      const filed = await fileUploads(plan.write, eventFolder((plan.write.slug as string | undefined) ?? row.slug));
      const write = filed.fields;
      const changed = { ...write, ...(plan.isPast === undefined ? {} : { is_past: plan.isPast }) };
      const { promoted } = await tried("update_event", updateEvent(ctx.admin, row.id, changed), EVENT_DB_ERRORS);
      await removeMoved(filed.moved);
      const following = plan.following.length ? await applyToFollowingWeeks(ctx.admin, row.id, Object.keys(write)) : [];
      if (write.recurrence === "weekly") await openWeeklyDates(ctx.admin);
      // More spots → the waitlist moves up, on the later weeks too when
      // they took the new capacity.
      let movedUp = 0;
      if ("capacity" in write) {
        const weeks = following.length ? await orElse(listEvents({ slugs: following }), [], "agent update_event weeks lookup") : [];
        if (promoted) await notifyPromotions(row.id);
        movedUp = promoted + (await promoteWaitlists(ctx.admin, weeks.map((w) => w.id)));
      }
      const slug = (write.slug as string | undefined) ?? row.slug;
      revalidateEventPaths(row.slug);
      if (slug !== row.slug) revalidateEventPaths(slug);
      return {
        updated: slug,
        url: `/events/${slug}`,
        fields: Object.keys(write).filter((k) => k !== "route_line"),
        ...(Object.keys(filed.moved).length ? { media_filed: filed.moved } : {}),
        ...(following.length ? { alsoUpdatedWeeks: following } : {}),
        ...(movedUp ? { movedUpFromWaitlist: movedUp } : {}),
      };
    },
  },
  {
    mutates: true,
    definition: {
      name: "duplicate_event",
      description:
        "Copy an event (all content, incl. route and gallery) to a new slug and date, e.g. to repeat it. Registrations are not copied; the copy gets a fresh QR token. The copy is a one-off, even of a weekly run (those repeat by themselves), unless `weekly` is true. Change the copy afterwards with update_event (e.g. its body's date line).",
      input_schema: obj(
        {
          slug: { type: "string", description: "Event to copy" },
          new_slug: { type: "string" },
          new_event_date: { type: "string", description: "YYYY-MM-DD" },
          new_title: { type: "string", description: "Optional; defaults to the original title" },
          weekly: {
            type: "boolean",
            description: "Optional: make the copy a NEW weekly series (6 weeks open at once). Default false: a one-off.",
          },
        },
        ["slug", "new_slug", "new_event_date"],
      ),
    },
    summarize: (i) => `Duplicate ${i.slug} → ${i.new_slug} on ${i.new_event_date}`,
    prepare: async (input) => {
      const { source, slug, date, title, endDate, weekly } = await planDuplicate(input);
      const to = { title, slug, dateLabel: eventDateLabel(date, endDate), weekly };
      return {
        summary: `Copy “${source.title}” to ${to.dateLabel} as /events/${slug}`,
        preview: {
          kind: "event-duplicate",
          from: { title: source.title, slug: source.slug, dateLabel: eventDateLabel(source.event_date, source.end_date as string | null) },
          to,
        },
      };
    },
    run: async (input, ctx) => {
      const { source, slug, date, title, endDate, weekly } = await planDuplicate(input);
      const rest: Record<string, unknown> = { ...source };
      // series_slug follows the new slug (the trigger sets it for weekly runs).
      for (const key of ["id", "created_at", "updated_at", "series_slug"]) delete rest[key];
      const copy = {
        ...rest,
        slug,
        event_date: date,
        end_date: endDate,
        title,
        recurrence: weekly ? "weekly" : null,
        is_past: (endDate ?? date) < berlinToday(),
      };
      const created = await tried("duplicate_event", createEvent(ctx.admin, copy), EVENT_DB_ERRORS);
      if (weekly) await openWeeklyDates(ctx.admin);
      revalidateEventPaths(created.slug);
      return {
        created: created.slug,
        url: `/events/${created.slug}`,
        admin_url: `/admin/events/${created.id}`,
      };
    },
  },
  {
    mutates: true,
    definition: {
      name: "delete_event",
      description:
        "Permanently delete an event with its registrations, check-ins and QR tokens. Irreversible. The newest week of a weekly run can't be deleted alone (it would come back): end the run first by setting recurrence to none on the last week to keep.",
      input_schema: obj({ slug: { type: "string" } }, ["slug"]),
    },
    summarize: (i) => `DELETE event ${i.slug} (irreversible)`,
    prepare: async (input, ctx) => {
      const row = await eventRow(str(input, "slug", 200, true)!);
      await assertDeleteSticks(row);
      const [counts] = await tried("delete_event counts", participantCounts(ctx.admin, [row.id]));
      const registrations = (counts?.registered ?? 0) + (counts?.waitlisted ?? 0);
      const checkIns = counts?.checked_in ?? 0;
      const dateLabel = eventDateLabel(row.event_date, row.end_date as string | null);
      const lost = [
        registrations ? `${registrations} registration${registrations === 1 ? "" : "s"}` : "",
        checkIns ? `${checkIns} check-in${checkIns === 1 ? "" : "s"}` : "",
      ].filter(Boolean);
      return {
        summary: `DELETE “${row.title}” (${dateLabel})${lost.length ? ` with ${lost.join(" and ")}` : ""}. Irreversible.`,
        preview: { kind: "event-delete", title: row.title, slug: row.slug, dateLabel, registrations, checkIns },
      };
    },
    run: async (input, ctx) => {
      const row = await eventRow(str(input, "slug", 200, true)!);
      await assertDeleteSticks(row);
      const { id, slug } = row;
      await tried("delete_event", deleteEvent(ctx.admin, id));
      revalidateEventPaths(slug);
      return { deleted: slug };
    },
  },

  // ----- event participants (write) -----
  {
    mutates: true,
    definition: {
      name: "register_member",
      description:
        "Register a member for an upcoming event (event slug + member_id from find_members). If the event is full they join the end of the waitlist. Set confirm_over_capacity only when the admin explicitly asks to give them a confirmed spot beyond the capacity.",
      input_schema: obj(
        {
          slug: { type: "string", description: "Event slug" },
          member_id: { type: "string", description: "id from find_members" },
          confirm_over_capacity: { type: "boolean", description: "Default false" },
        },
        ["slug", "member_id"],
      ),
    },
    summarize: async (i, ctx) =>
      `Register ${await memberLabel(ctx.admin, i.member_id)} for ${await eventLabel(i.slug)}${
        i.confirm_over_capacity === true ? " — confirmed even if full" : ""
      }`,
    run: async (input) => {
      const { eventId, memberId } = await participantTarget(input);
      const result = await adminRegisterMember(eventId, memberId, {
        confirm: input.confirm_over_capacity === true,
      });
      // adminRegisterMember already emails anyone it moved up from the waitlist.
      return actionOutcome(result);
    },
  },
  {
    mutates: true,
    definition: {
      name: "cancel_registration",
      description:
        "Remove a member's registration (confirmed or waitlisted) from an event. A freed confirmed spot on an upcoming event goes to the first person on the waitlist, who is emailed.",
      input_schema: obj(
        { slug: { type: "string", description: "Event slug" }, member_id: { type: "string" } },
        ["slug", "member_id"],
      ),
    },
    summarize: async (i, ctx) => `Remove ${await memberLabel(ctx.admin, i.member_id)} from ${await eventLabel(i.slug)}`,
    run: async (input) => {
      const { eventId, memberId } = await participantTarget(input);
      return actionOutcome(await adminCancelRegistration(eventId, memberId));
    },
  },
  {
    mutates: true,
    definition: {
      name: "set_registration_status",
      description:
        "Move a registered member between a confirmed spot and the waitlist by hand. Confirming overrides the capacity (may go over it) and emails them. Moving to the waitlist puts them at the back of the queue, only works on a full event with a capacity, and gives the freed spot to whoever waited longest (emailed).",
      input_schema: obj(
        {
          slug: { type: "string", description: "Event slug" },
          member_id: { type: "string" },
          status: { type: "string", enum: ["confirmed", "waitlisted"] },
        },
        ["slug", "member_id", "status"],
      ),
    },
    summarize: async (i, ctx) =>
      `${i.status === "waitlisted" ? "Move to the back of the waitlist:" : "Give a confirmed spot to"} ${await memberLabel(
        ctx.admin,
        i.member_id,
      )} at ${await eventLabel(i.slug)}`,
    run: async (input) => {
      const status = input.status;
      if (status !== "confirmed" && status !== "waitlisted") {
        throw new ToolInputError('status must be "confirmed" or "waitlisted".');
      }
      const { eventId, memberId } = await participantTarget(input);
      return actionOutcome(await adminSetRegistrationStatus(eventId, memberId, status));
    },
  },
  {
    mutates: true,
    definition: {
      name: "check_in_member",
      description:
        "Check a member in by hand (from the event day on; also after the event, to fix a forgotten check-in). Awards the usual attendance points. Works without a registration (they count as a walk-in).",
      input_schema: obj(
        { slug: { type: "string", description: "Event slug" }, member_id: { type: "string" } },
        ["slug", "member_id"],
      ),
    },
    summarize: async (i, ctx) => `Check in ${await memberLabel(ctx.admin, i.member_id)} at ${await eventLabel(i.slug)}`,
    run: async (input) => {
      const { eventId, memberId } = await participantTarget(input);
      return actionOutcome(await adminCheckIn(eventId, memberId));
    },
  },
  {
    mutates: true,
    definition: {
      name: "undo_check_in",
      description: "Undo a member's check-in at an event (QR or manual) and remove the attendance points it earned.",
      input_schema: obj(
        { slug: { type: "string", description: "Event slug" }, member_id: { type: "string" } },
        ["slug", "member_id"],
      ),
    },
    summarize: async (i, ctx) =>
      `Undo the check-in of ${await memberLabel(ctx.admin, i.member_id)} at ${await eventLabel(i.slug)} (removes its points)`,
    run: async (input) => {
      const { eventId, memberId } = await participantTarget(input);
      return actionOutcome(await adminUndoCheckIn(eventId, memberId));
    },
  },

  // ----- members & scoring -----
  {
    mutates: false,
    definition: {
      name: "list_members",
      description:
        "Browse members (newest first) with id, name, city, Strava link status, total points and leaderboard opt-out. Optional name search. To look someone up by name, email or city, use find_members.",
      input_schema: obj({
        search: { type: "string", description: "Matches first or last name" },
        limit: { type: "integer", description: "Default 50" },
      }),
    },
    summarize: () => "List members",
    run: async (input, ctx) => {
      const search = str(input, "search", 60)?.replace(/[%,()]/g, "").toLowerCase() ?? "";
      const members = await tried("list_members", memberList(ctx.admin));
      return members
        .filter((m) => [m.first_name, m.last_name].some((name) => (name ?? "").toLowerCase().includes(search)))
        .slice(0, Math.min(Number(input.limit) || 50, 200))
        .map((m) => ({
          id: m.id,
          name: [m.first_name, m.last_name].filter(Boolean).join(" ") || "(no name)",
          city: m.city,
          country: m.country,
          strava_linked: m.strava_athlete_id != null,
          points: m.total_points,
          hidden_from_leaderboard: m.leaderboard_opt_out,
          joined: m.created_at,
        }));
    },
  },
  {
    mutates: false,
    definition: {
      name: "find_members",
      description:
        "Find members by name, email or city (every word must match; at least 2 letters). Returns up to 20 with id (needed by the participant and points tools), name, email (null for Strava-only accounts), city, points, registrations, check-ins, is_admin and blocked. If several match, ask the admin which one.",
      input_schema: obj({ query: { type: "string", description: 'e.g. "Sara", "sara kim", "Berlin"' } }, ["query"]),
    },
    summarize: (i) => `Find members "${i.query}"`,
    run: async (input, ctx) => {
      const words = memberSearchWords(str(input, "query", 200, true)!);
      if (words.length === 0) throw new ToolInputError("query needs at least 2 letters.");
      const members = await tried("find_members", memberList(ctx.admin));
      const hits = matchMembers(members, words).sort(compareMembers("name"));
      return {
        members: hits.slice(0, 20).map((row) => memberHit(row)),
        ...(hits.length > 20 ? { note: `${hits.length} match — showing 20. Narrow the query.` } : {}),
      };
    },
  },
  {
    mutates: true,
    definition: {
      name: "adjust_points",
      description:
        "Award (positive points) or deduct (negative points) for a member by hand, with a reason. The member sees the reason in their points history, so write it for them in plain words (e.g. \"Thanks for pacing the Sunday long run\"). Whole number, not 0, at most ±10000; reason up to 300 characters. Ask the admin for the reason if they didn't give one.",
      input_schema: obj(
        {
          member_id: { type: "string", description: "id from find_members" },
          points: { type: "integer", description: "e.g. 50 or -20" },
          reason: { type: "string", description: "Shown to the member; max 300 characters" },
        },
        ["member_id", "points", "reason"],
      ),
    },
    summarize: async (i, ctx) => {
      const points = Number(i.points);
      const who = await memberLabel(ctx.admin, i.member_id);
      const what = points < 0 ? `Deduct ${-points} pts from ${who}` : `Award +${points} pts to ${who}`;
      return `${what}: “${String(i.reason ?? "").trim()}”`;
    },
    run: async (input, ctx) => {
      const memberId = memberIdOf(input);
      const points = adjustmentPointsOf(input);
      const reason = adjustmentReasonOf(input);
      const result = await tried("adjust_points", adminAdjustPoints(ctx.admin, memberId, points, reason));
      switch (result.status) {
        case "adjusted":
          break;
        case "no_profile":
          throw new ToolInputError("No member with that id. Use find_members.");
        case "invalid_points":
          throw new ToolInputError("points must be a whole number from -10000 to 10000, and not 0.");
        case "invalid_note":
          throw new ToolInputError("A reason of at most 300 characters is required.");
      }
      revalidateMemberPaths(memberId);
      const name = await memberLabel(ctx.admin, memberId);
      return {
        done: points > 0 ? `Awarded +${points} pts to ${name}` : `Deducted ${-points} pts from ${name}`,
        reason,
      };
    },
  },
  {
    mutates: false,
    definition: {
      name: "get_community_stats",
      description: "Community totals (members, strides, check-ins) and the public leaderboard top 10.",
      input_schema: obj({}),
    },
    summarize: () => "Read community stats",
    run: async () => {
      const [stats, board] = await Promise.all([communityStats(), leaderboard(10)]);
      return { stats, leaderboard: board };
    },
  },
  {
    mutates: false,
    definition: {
      name: "list_score_actions",
      description:
        "The points menu: each action key, points, description, active flag. (Manual awards/deductions aren't on the menu: use adjust_points.)",
      input_schema: obj({}),
    },
    summarize: () => "List score actions",
    run: async () => (await scoreActions()).filter((action) => action.key !== ADMIN_ADJUSTMENT),
  },
  {
    mutates: true,
    definition: {
      name: "set_score_action",
      description: "Create a score action or change its points/description/active flag. Affects future awards only.",
      input_schema: obj(
        {
          key: { type: "string", description: "snake_case action key" },
          points: { type: "integer" },
          description: { type: "string" },
          is_active: { type: "boolean" },
        },
        ["key"],
      ),
    },
    summarize: (i) =>
      `Score action ${i.key}: ${[
        i.points != null && `${i.points} pts`,
        i.is_active != null && (i.is_active ? "active" : "inactive"),
        i.description != null && "description",
      ]
        .filter(Boolean)
        .join(", ")}`,
    run: async (input, ctx) => {
      const key = str(input, "key", 60, true)!;
      if (!/^[a-z0-9_]+$/.test(key)) throw new ToolInputError("key must be snake_case.");
      if (key === ADMIN_ADJUSTMENT) {
        throw new ToolInputError(`${ADMIN_ADJUSTMENT} isn't on the points menu: its points are set per entry with adjust_points.`);
      }
      const row: { points?: number; description?: string; is_active?: boolean } = {};
      const points = num(input, "points");
      if (points != null) {
        if (points < 0) throw new ToolInputError("points must be ≥ 0.");
        row.points = Math.round(points);
      }
      if (input.description != null) row.description = str(input, "description", 300) ?? "";
      if (typeof input.is_active === "boolean") row.is_active = input.is_active;
      const { points: worth, description = "" } = row;
      if (!(await updateScoreAction(ctx.admin, key, row))) {
        if (worth == null) throw new ToolInputError("New actions need points.");
        await addScoreAction(ctx.admin, { ...row, key, points: worth, description });
      }
      revalidatePath("/admin/scoring");
      return { key, saved: ["key", ...Object.keys(row)] };
    },
  },

  // ----- admins -----
  {
    mutates: false,
    definition: {
      name: "list_admins",
      description: "Admin seats (max 3): email label and whether a Strava athlete is linked.",
      input_schema: obj({}),
    },
    summarize: () => "List admin seats",
    run: async (_input, ctx) => {
      return (await seats(ctx.admin)).map((a) => ({ email: a.email, strava_linked: a.strava_athlete_id != null, since: a.created_at }));
    },
  },
  {
    mutates: true,
    definition: {
      name: "add_admin",
      description: "Give someone an admin seat by email (max 3 seats). They become admin when they log in with that email.",
      input_schema: obj({ email: { type: "string" } }, ["email"]),
    },
    summarize: (i) => `Add admin seat for ${i.email}`,
    run: async (input, ctx) => {
      const email = str(input, "email", 200, true)!.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ToolInputError("Invalid email.");
      await addSeat(ctx.admin, email);
      revalidatePath("/admin/admins");
      return { added: email };
    },
  },
  {
    mutates: true,
    definition: {
      name: "remove_admin",
      description: "Remove an admin seat by its email. You cannot remove your own seat.",
      input_schema: obj({ email: { type: "string" } }, ["email"]),
    },
    summarize: (i) => `Remove admin seat ${i.email}`,
    run: async (input, ctx) => {
      const email = str(input, "email", 200, true)!.toLowerCase();
      const seat = (await seats(ctx.admin)).find((s) => s.email.toLowerCase() === email);
      if (!seat) throw new ToolInputError(`No admin seat for ${email}.`);
      if (seat.id === ctx.seatId) throw new ToolInputError("You can't remove your own seat.");
      await removeSeat(ctx.admin, seat.id);
      revalidatePath("/admin/admins");
      return { removed: email };
    },
  },

  // ----- newsletter (read) -----
  {
    mutates: false,
    definition: {
      name: "newsletter_overview",
      description: "Resend status: sending domain, sender, subscriber counts (site vs Resend list), last-7-day email totals.",
      input_schema: obj({}),
    },
    summarize: () => "Read newsletter overview",
    run: () => newsletter.getOverview(),
  },
  {
    mutates: false,
    definition: {
      name: "list_subscribers",
      description: "Newsletter subscribers with sync/unsubscribe status.",
      input_schema: obj({}),
    },
    summarize: () => "List subscribers",
    run: () => newsletter.listSubscribers(),
  },
  {
    mutates: false,
    definition: {
      name: "list_broadcasts",
      description: "Newsletter broadcasts (drafts, scheduled, sent) with ids.",
      input_schema: obj({}),
    },
    summarize: () => "List broadcasts",
    run: () => newsletter.listBroadcasts(),
  },
  {
    mutates: false,
    definition: {
      name: "get_broadcast",
      description: "One broadcast incl. subject and HTML; for sent ones, delivery/open/click stats.",
      input_schema: obj({ id: { type: "string" } }, ["id"]),
    },
    summarize: (i) => `Read broadcast ${i.id}`,
    run: (input) => newsletter.getBroadcast(str(input, "id", 100, true)!),
  },
  {
    mutates: false,
    definition: {
      name: "list_recent_emails",
      description: "Recently sent emails from the domain (login links, tests, one-offs) with delivery status.",
      input_schema: obj({ limit: { type: "integer", description: "Default 20" } }),
    },
    summarize: () => "List recent emails",
    run: (input) => newsletter.listEmails(Math.min(Number(input.limit) || 20, 100)),
  },
  {
    mutates: false,
    definition: {
      name: "get_email_metrics",
      description: "Email totals (delivered, opened, clicked, bounced, rates) for a date range. Defaults to the last 7 days.",
      input_schema: obj({
        start_date: { type: "string", description: "YYYY-MM-DD" },
        end_date: { type: "string", description: "YYYY-MM-DD" },
      }),
    },
    summarize: () => "Read email metrics",
    run: (input) => newsletter.getMetrics(str(input, "start_date", 10), str(input, "end_date", 10)),
  },

  // ----- newsletter (write) -----
  {
    mutates: true,
    definition: {
      name: "sync_subscribers",
      description: "Push website sign-ups that aren't in the Resend list yet into it.",
      input_schema: obj({}),
    },
    summarize: () => "Sync new subscribers to Resend",
    run: () => newsletter.syncSubscribers(),
  },
  {
    mutates: true,
    definition: {
      name: "add_subscriber",
      description: "Add an email to the newsletter (database + Resend list). Only add people who agreed to get the newsletter.",
      input_schema: obj({ email: { type: "string" }, first_name: { type: "string" } }, ["email"]),
    },
    summarize: (i) => `Add subscriber ${i.email}`,
    run: (input) => newsletter.addSubscriber(str(input, "email", 200, true)!, str(input, "first_name", 100) ?? ""),
  },
  {
    mutates: true,
    definition: {
      name: "set_subscriber_unsubscribed",
      description: "Unsubscribe (true) or resubscribe (false) an email in Resend.",
      input_schema: obj({ email: { type: "string" }, unsubscribed: { type: "boolean" } }, ["email", "unsubscribed"]),
    },
    summarize: (i) => `${i.unsubscribed ? "Unsubscribe" : "Resubscribe"} ${i.email}`,
    run: (input) => newsletter.setUnsubscribed(str(input, "email", 200, true)!, input.unsubscribed === true),
  },
  {
    mutates: true,
    definition: {
      name: "remove_subscriber",
      description: "Remove an email from the newsletter entirely (database + Resend).",
      input_schema: obj({ email: { type: "string" } }, ["email"]),
    },
    summarize: (i) => `Remove subscriber ${i.email}`,
    run: (input) => newsletter.removeSubscriber(str(input, "email", 200, true)!),
  },
  {
    mutates: true,
    definition: {
      name: "create_broadcast_draft",
      description:
        "Create a newsletter DRAFT (not sent). body is plain text: blank line = paragraph, '# Heading', '- bullet', **bold**, [text](url). The YRC layout and unsubscribe link are added automatically. Show the admin the full text before calling.",
      input_schema: obj(
        {
          subject: { type: "string" },
          preview_text: { type: "string", description: "Inbox preview line" },
          body: { type: "string" },
          name: { type: "string", description: "Internal name; defaults to subject" },
        },
        ["subject", "body"],
      ),
    },
    summarize: (i) => `Create newsletter draft "${i.subject}"`,
    run: (input) => {
      const previewText = str(input, "preview_text", 200) ?? "";
      return newsletter.createBroadcast({
        subject: str(input, "subject", 200, true)!,
        name: str(input, "name", 200),
        previewText,
        html: renderNewsletterHtml(str(input, "body", 50_000, true)!, previewText),
      });
    },
  },
  {
    mutates: true,
    definition: {
      name: "send_broadcast",
      description: "Send a broadcast draft to the whole list now, or schedule it (scheduled_at: ISO 8601 or natural language like 'tomorrow at 9am CET').",
      input_schema: obj({ id: { type: "string" }, scheduled_at: { type: "string" } }, ["id"]),
    },
    summarize: (i) => `SEND broadcast ${i.id} to the whole list${i.scheduled_at ? ` at ${i.scheduled_at}` : " now"}`,
    run: (input) => newsletter.sendBroadcast(str(input, "id", 100, true)!, str(input, "scheduled_at", 100)),
  },
  {
    mutates: true,
    definition: {
      name: "send_email",
      description:
        "Send one email in the NEWSLETTER layout from the newsletter sender (e.g. to test how a broadcast looks). For personal email, replies and anything from kambiz@ or info@, use send_mail instead. body uses the same plain-text format as broadcasts.",
      input_schema: obj(
        { to: { type: "string" }, subject: { type: "string" }, body: { type: "string" } },
        ["to", "subject", "body"],
      ),
    },
    summarize: (i) => `Send newsletter-layout email "${i.subject}" to ${i.to}`,
    run: (input) =>
      newsletter.sendEmail({
        to: str(input, "to", 200, true)!,
        subject: str(input, "subject", 200, true)!,
        html: withoutUnsubscribePlaceholder(renderNewsletterHtml(str(input, "body", 50_000, true)!)),
      }),
  },
];

const allTools: AgentTool[] = [...tools, ...mailTools, ...contentTools];

export const AGENT_TOOLS = new Map(allTools.map((t) => [t.definition.name, t]));

/** The tools bound to one admin's request, in the agent loop's shape. */
export function agentLoopTools(ctx: ToolContext): Map<string, LoopTool> {
  return new Map(allTools.map((t) => [t.definition.name, loopToolOf(t, ctx)]));
}
