import { revalidatePath } from "next/cache";

import { dbErrorMessage, type ActionResult } from "@/lib/action-result";
import {
  adminCancelRegistration,
  adminCheckIn,
  adminRegisterMember,
  adminSetRegistrationStatus,
  adminUndoCheckIn,
} from "@/lib/actions/participants-admin";
import { getAuthEmails } from "@/lib/admin-users";
import { EVENT_CATEGORIES, normalizeEventGallery } from "@/lib/content-shared";
import { notifyPromotions } from "@/lib/event-emails";
import * as newsletter from "@/lib/newsletter";
import { renderNewsletterHtml, withoutUnsubscribePlaceholder } from "@/lib/newsletter-template";
import type { LoopTool } from "@/lib/agent/loop";
import { eventPeople, matchMembers, memberHit, memberSearchWords, type MemberRow } from "@/lib/agent/people";
import { buildParticipants, displayName, type AttendanceInput, type RegistrationInput } from "@/lib/participants";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyToFollowingWeeks, openWeeklyDates } from "@/lib/event-series";

/**
 * Tools for the admin Agent. Server-only — executors use the service-role
 * client, so they may only run inside an action that passed requireAdmin().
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
  summarize: (input: Input) => string | Promise<string>;
  run: (input: Input, ctx: ToolContext) => Promise<unknown>;
}

export interface ToolContext {
  /** The calling admin's seat (for "don't remove yourself"). */
  seatId: string;
  /** The calling admin's user id, recorded in the audit columns. */
  userId: string;
}

export class ToolInputError extends Error {}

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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SLUG_RE = /^[a-z0-9-]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ledger-only score action for manual adjustments (0014): each entry carries
 * its own points, so its menu row (points, active flag) means nothing.
 */
const ADMIN_ADJUSTMENT = "admin_adjustment";

/** Log a Supabase error; the model gets a human sentence, never the raw one. */
function dbFailure(what: string, error: { code?: string | null; message?: string | null }): never {
  console.error(`agent ${what} failed:`, error.code, error.message);
  throw new ToolInputError(dbErrorMessage(error));
}

/** `member_id` from find_members (profile id = auth user id). */
function memberIdOf(input: Input): string {
  const id = str(input, "member_id", 100, true)!;
  if (!UUID_RE.test(id)) throw new ToolInputError('"member_id" must be a member id from find_members.');
  return id;
}

/** Spots on an event: a whole number 1–10000, or null = unlimited. */
function capacityOf(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isInteger(n) || n < 1 || n > 10_000) {
    throw new ToolInputError("capacity must be a whole number from 1 to 10000, or null for unlimited.");
  }
  return n;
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
async function memberLabel(id: unknown): Promise<string> {
  if (typeof id !== "string" || !UUID_RE.test(id)) return `member "${String(id ?? "")}"`;
  const { data } = await createAdminClient()
    .from("profiles")
    .select("first_name, last_name")
    .eq("id", id)
    .maybeSingle();
  if (!data) return `unknown member ${id}`;
  return data.first_name || data.last_name ? displayName(data) : `${displayName(data)} (${id.slice(0, 8)})`;
}

/** Approval-card label for an event slug: its title and date. */
async function eventLabel(slug: unknown): Promise<string> {
  if (typeof slug !== "string" || !slug) return "an unknown event";
  const { data } = await createAdminClient()
    .from("events")
    .select("title, event_date")
    .eq("slug", slug)
    .maybeSingle();
  return data ? `“${data.title}” (${data.event_date})` : `unknown event ${slug}`;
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
async function promoteWaitlists(eventIds: readonly string[]): Promise<number> {
  const admin = createAdminClient();
  let total = 0;
  for (const id of eventIds) {
    const { data, error } = await admin.rpc("promote_waitlist", { p_event_id: id });
    if (error) {
      console.error("agent promote_waitlist failed:", error.code, error.message);
      continue;
    }
    const moved = Number(data ?? 0);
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
  if (slug) revalidatePath(`/events/${slug}`);
}

async function eventIdBySlug(slug: string): Promise<{ id: string; slug: string }> {
  const { data, error } = await createAdminClient()
    .from("events")
    .select("id, slug")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ToolInputError(`No event with slug "${slug}". Use list_events to find it.`);
  return data;
}

/** Event fields shared by create/update; only keys present in input. */
const EVENT_FIELD_SCHEMA = {
  title: { type: "string" },
  slug: { type: "string", description: "URL slug, lowercase a-z 0-9 and dashes" },
  excerpt: { type: "string", description: "One or two sentence summary" },
  cover: { type: "string", description: "ImageKit path, e.g. /YRC/Community/IMG_2469.JPG" },
  event_date: { type: "string", description: "YYYY-MM-DD" },
  end_date: { type: ["string", "null"], description: "YYYY-MM-DD for multi-day events" },
  location: { type: "string" },
  city: { type: "string" },
  category: { type: "string", enum: [...EVENT_CATEGORIES] },
  registration_url: { type: ["string", "null"], description: "External sign-up link, if any" },
  recurrence: { type: ["string", "null"], enum: ["weekly", null] },
  start_time: { type: ["string", "null"], description: "HH:MM, local time" },
  duration_minutes: { type: ["integer", "null"] },
  meeting_point: { type: ["string", "null"] },
  finish_point: { type: ["string", "null"] },
  capacity: {
    type: ["integer", "null"],
    description:
      "Confirmed spots, 1–10000; null = unlimited. When full, new sign-ups join the waitlist; raising it moves the first people on the waitlist up (they're emailed).",
  },
  distance_km: { type: ["number", "null"] },
  elevation_gain_m: { type: ["integer", "null"] },
  route_notes: { type: ["string", "null"] },
  what_to_bring: { type: ["string", "null"] },
  coach_tips: { type: ["string", "null"] },
  overview: {
    type: ["string", "null"],
    description: "2–3 short Markdown lines shown under the at-a-glance icons: what, when, how far, where to meet. **Bold** the key facts.",
  },
  gallery: {
    type: "array",
    description: "Full replacement list of gallery media (order = display order). Videos need a poster image path.",
    items: {
      type: "object",
      properties: {
        src: { type: "string", description: "ImageKit path, e.g. /YRC/Events/x/IMG_1.mov" },
        type: { type: "string", enum: ["image", "video"] },
        poster: { type: "string", description: "ImageKit path of a still, for videos" },
        alt: { type: "string", description: "Short description for screen readers" },
      },
      required: ["src"],
      additionalProperties: false,
    },
  },
  body: {
    type: "string",
    description:
      "\"Explore the details\" in Markdown: optional `### kicker` line, an intro paragraph, then `## The session`, `## Meet & move` (list items starting with **HH:MM** render as a timeline), `## Pack your kit` (list renders as a checklist) and a closing `> sign-off` line.",
  },
} as const;

function eventFields(input: Input): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(input, k);
  for (const key of ["title", "excerpt", "cover", "location", "city"]) {
    if (has(key)) out[key] = str(input, key, key === "excerpt" ? 500 : 200, true);
  }
  if (has("slug")) {
    const slug = str(input, "slug", 200, true)!;
    if (!SLUG_RE.test(slug)) throw new ToolInputError("slug may only contain a-z, 0-9 and dashes.");
    out.slug = slug;
  }
  for (const key of ["event_date", "end_date"]) {
    if (!has(key)) continue;
    const value = str(input, key, 10, key === "event_date") ?? null;
    if (value && !DATE_RE.test(value)) throw new ToolInputError(`${key} must be YYYY-MM-DD.`);
    out[key] = value;
  }
  if (has("category")) {
    const category = str(input, "category", 20, true)!;
    if (!(EVENT_CATEGORIES as readonly string[]).includes(category)) {
      throw new ToolInputError(`category must be one of: ${EVENT_CATEGORIES.join(", ")}.`);
    }
    out.category = category;
  }
  if (has("recurrence")) out.recurrence = input.recurrence === "weekly" ? "weekly" : null;
  if (has("start_time")) {
    const t = str(input, "start_time", 5) ?? null;
    if (t && !TIME_RE.test(t)) throw new ToolInputError("start_time must be HH:MM.");
    out.start_time = t;
  }
  for (const key of ["duration_minutes", "elevation_gain_m"]) {
    if (has(key)) {
      const n = num(input, key);
      out[key] = n == null ? null : Math.round(n);
    }
  }
  if (has("capacity")) out.capacity = capacityOf(input.capacity);
  if (has("distance_km")) {
    const n = num(input, "distance_km");
    if (n != null && n <= 0) throw new ToolInputError("distance_km must be > 0.");
    out.distance_km = n ?? null;
  }
  for (const key of ["registration_url", "meeting_point", "finish_point", "route_notes", "what_to_bring", "coach_tips"]) {
    if (has(key)) out[key] = str(input, key, 500) ?? null;
  }
  if (has("overview")) out.overview = str(input, "overview", 2000) ?? null;
  if (has("gallery")) {
    if (!Array.isArray(input.gallery)) throw new ToolInputError("gallery must be an array.");
    out.gallery = normalizeEventGallery(input.gallery);
  }
  if (has("body")) out.body = str(input, "body", 100_000) ?? "";
  return out;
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
// tools
// ---------------------------------------------------------------------------

const tools: AgentTool[] = [
  // ----- events (read) -----
  {
    mutates: false,
    definition: {
      name: "list_events",
      description:
        "List events (newest first for past, soonest first otherwise) with slug, title, dates, city, category, recurrence, capacity (\"unlimited\" or a number of spots) and how many are confirmed / waitlisted.",
      input_schema: obj({
        scope: { type: "string", enum: ["upcoming", "past", "all"], description: "Default upcoming" },
        limit: { type: "integer", description: "Max rows, default 25" },
      }),
    },
    summarize: () => "List events",
    run: async (input) => {
      const scope = input.scope === "past" || input.scope === "all" ? input.scope : "upcoming";
      const admin = createAdminClient();
      let query = admin
        .from("events")
        .select("id, slug, title, event_date, end_date, start_time, city, category, is_past, recurrence, registration_url, capacity")
        .order("event_date", { ascending: scope !== "past" })
        .limit(Math.min(Number(input.limit) || 25, 100));
      if (scope !== "all") query = query.eq("is_past", scope === "past");
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      const counts = new Map<string, { registered: number; waitlisted: number }>();
      if (rows.length) {
        const { data: countRows, error: countError } = await admin
          .from("event_participant_counts")
          .select("event_id, registered, waitlisted")
          .in(
            "event_id",
            rows.map((e) => e.id),
          );
        if (countError) console.error("agent list_events counts failed:", countError.code, countError.message);
        for (const c of countRows ?? []) counts.set(c.event_id, c);
      }
      return rows.map(({ id, capacity, ...event }) => ({
        ...event,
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
      description: "Full details of one event (all fields incl. body), plus whether it has a GPX route and its check-in token count.",
      input_schema: obj({ slug: { type: "string" } }, ["slug"]),
    },
    summarize: (i) => `Read event ${i.slug}`,
    run: async (input) => {
      const { id } = await eventIdBySlug(str(input, "slug", 200, true)!);
      const { data, error } = await createAdminClient().from("events").select("*").eq("id", id).single();
      if (error) throw new Error(error.message);
      const { route_line, ...rest } = data as Record<string, unknown>;
      return { ...rest, has_route: Array.isArray(route_line) && route_line.length > 1 };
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
    run: async (input) => {
      const slug = str(input, "slug", 200, true)!;
      const admin = createAdminClient();
      const { data: event, error } = await admin
        .from("events")
        .select("id, slug, title, event_date, is_past, capacity")
        .eq("slug", slug)
        .maybeSingle();
      if (error) dbFailure("list_event_people", error);
      if (!event) throw new ToolInputError(`No event with slug "${slug}". Use list_events to find it.`);
      const profile = "profiles(id, first_name, last_name, avatar_url)";
      const [reg, att] = await Promise.all([
        admin
          .from("event_registrations")
          .select(`profile_id, created_at, status, added_by, ${profile}`)
          .eq("event_id", event.id)
          .order("created_at")
          .order("id"),
        admin
          .from("event_attendance")
          .select(`profile_id, checked_in_at, checked_in_by, ${profile}`)
          .eq("event_id", event.id)
          .order("checked_in_at"),
      ]);
      if (reg.error) dbFailure("list_event_people registrations", reg.error);
      if (att.error) dbFailure("list_event_people attendance", att.error);
      const registrations = (reg.data ?? []) as RegistrationInput[];
      const attendance = (att.data ?? []) as AttendanceInput[];
      const emails = await getAuthEmails(admin, [
        ...new Set([...registrations, ...attendance].map((r) => r.profile_id)),
      ]);
      return eventPeople(event, buildParticipants(registrations, attendance, emails));
    },
  },

  // ----- events (write) -----
  {
    mutates: true,
    definition: {
      name: "create_event",
      description:
        "Create a new event (also creates its QR check-in token). Required: title, slug, excerpt, cover, event_date, location, city, category. Ask the admin for anything missing rather than inventing it.",
      input_schema: obj(EVENT_FIELD_SCHEMA, ["title", "slug", "excerpt", "cover", "event_date", "location", "city", "category"]),
    },
    summarize: (i) => `Create event "${i.title}" on ${i.event_date} (${i.slug})`,
    run: async (input) => {
      const fields = eventFields(input);
      const admin = createAdminClient();
      const { data, error } = await admin.from("events").insert({ body: "", ...fields }).select("id, slug").single();
      if (error) throw new Error(error.message);
      await admin.from("event_checkin_tokens").insert({ event_id: data.id });
      if (fields.recurrence === "weekly") await openWeeklyDates();
      revalidateEventPaths(data.slug);
      return { created: data.slug, url: `/events/${data.slug}` };
    },
  },
  {
    mutates: true,
    definition: {
      name: "update_event",
      description:
        "Change fields of an existing event. Pass only the fields to change (`changes`). Use get_event first to see current values. Raising `capacity` moves people up from the waitlist automatically (they're emailed); lowering it never removes anyone.",
      input_schema: obj(
        {
          slug: { type: "string", description: "Current slug of the event" },
          changes: { type: "object", properties: EVENT_FIELD_SCHEMA, additionalProperties: false },
          apply_to_following_weeks: {
            type: "boolean",
            description:
              "Weekly runs only: also copy the changed content to the later weeks of the series (default true). Dates and registrations are never changed.",
          },
        },
        ["slug", "changes"],
      ),
    },
    summarize: (i) => `Update event ${i.slug}: ${Object.keys((i.changes as Input) ?? {}).join(", ")}`,
    run: async (input) => {
      const { id, slug } = await eventIdBySlug(str(input, "slug", 200, true)!);
      const fields = eventFields((input.changes as Input) ?? {});
      if (Object.keys(fields).length === 0) throw new ToolInputError("No changes given.");
      const { error } = await createAdminClient()
        .from("events")
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw new Error(error.message);
      const following = input.apply_to_following_weeks === false ? [] : await applyToFollowingWeeks(id);
      if (fields.recurrence === "weekly") await openWeeklyDates();
      // More spots → the waitlist moves up. The following weeks take this
      // week's capacity whenever they're updated, so check them too.
      let movedUp = 0;
      if ("capacity" in fields || following.length) {
        const { data: weeks, error: weeksError } = following.length
          ? await createAdminClient().from("events").select("id").in("slug", following)
          : { data: [] as { id: string }[], error: null };
        if (weeksError) console.error("agent update_event weeks lookup failed:", weeksError.message);
        movedUp = await promoteWaitlists([
          ...("capacity" in fields ? [id] : []),
          ...(weeks ?? []).map((w) => w.id),
        ]);
      }
      revalidateEventPaths(slug);
      if (fields.slug && fields.slug !== slug) revalidateEventPaths(fields.slug as string);
      return {
        updated: (fields.slug as string) ?? slug,
        fields: Object.keys(fields),
        ...(following.length ? { alsoUpdatedWeeks: following } : {}),
        ...(movedUp ? { movedUpFromWaitlist: movedUp } : {}),
      };
    },
  },
  {
    mutates: true,
    definition: {
      name: "duplicate_event",
      description: "Copy an event (all content, incl. route) to a new slug and date — e.g. to repeat an event. Also creates a fresh QR token.",
      input_schema: obj(
        {
          slug: { type: "string", description: "Event to copy" },
          new_slug: { type: "string" },
          new_event_date: { type: "string", description: "YYYY-MM-DD" },
          new_title: { type: "string", description: "Optional; defaults to the original title" },
        },
        ["slug", "new_slug", "new_event_date"],
      ),
    },
    summarize: (i) => `Duplicate ${i.slug} → ${i.new_slug} on ${i.new_event_date}`,
    run: async (input) => {
      const { id } = await eventIdBySlug(str(input, "slug", 200, true)!);
      const newSlug = str(input, "new_slug", 200, true)!;
      const newDate = str(input, "new_event_date", 10, true)!;
      if (!SLUG_RE.test(newSlug)) throw new ToolInputError("new_slug may only contain a-z, 0-9 and dashes.");
      if (!DATE_RE.test(newDate)) throw new ToolInputError("new_event_date must be YYYY-MM-DD.");
      const admin = createAdminClient();
      const { data: source, error } = await admin.from("events").select("*").eq("id", id).single();
      if (error) throw new Error(error.message);
      const rest: Record<string, unknown> = { ...source };
      for (const key of ["id", "created_at", "updated_at"]) delete rest[key];
      const shift = source.end_date
        ? Math.round((Date.parse(source.end_date) - Date.parse(source.event_date)) / 86_400_000)
        : null;
      const endDate =
        shift == null ? null : new Date(Date.parse(newDate) + shift * 86_400_000).toISOString().slice(0, 10);
      const { data: created, error: insertError } = await admin
        .from("events")
        .insert({
          ...rest,
          slug: newSlug,
          event_date: newDate,
          end_date: endDate,
          title: str(input, "new_title", 200) ?? source.title,
          is_past: false,
        })
        .select("id, slug")
        .single();
      if (insertError) throw new Error(insertError.message);
      await admin.from("event_checkin_tokens").insert({ event_id: created.id });
      revalidateEventPaths(created.slug);
      return { created: created.slug, url: `/events/${created.slug}` };
    },
  },
  {
    mutates: true,
    definition: {
      name: "delete_event",
      description: "Permanently delete an event with its registrations, check-ins and QR tokens. Irreversible.",
      input_schema: obj({ slug: { type: "string" } }, ["slug"]),
    },
    summarize: (i) => `DELETE event ${i.slug} (irreversible)`,
    run: async (input) => {
      const { id, slug } = await eventIdBySlug(str(input, "slug", 200, true)!);
      const { error } = await createAdminClient().from("events").delete().eq("id", id);
      if (error) throw new Error(error.message);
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
    summarize: async (i) =>
      `Register ${await memberLabel(i.member_id)} for ${await eventLabel(i.slug)}${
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
    summarize: async (i) => `Remove ${await memberLabel(i.member_id)} from ${await eventLabel(i.slug)}`,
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
    summarize: async (i) =>
      `${i.status === "waitlisted" ? "Move to the back of the waitlist:" : "Give a confirmed spot to"} ${await memberLabel(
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
    summarize: async (i) => `Check in ${await memberLabel(i.member_id)} at ${await eventLabel(i.slug)}`,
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
    summarize: async (i) =>
      `Undo the check-in of ${await memberLabel(i.member_id)} at ${await eventLabel(i.slug)} (removes its points)`,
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
    run: async (input) => {
      const admin = createAdminClient();
      let query = admin
        .from("profiles")
        .select("id, first_name, last_name, city, country, strava_athlete_id, leaderboard_opt_out, created_at")
        .order("created_at", { ascending: false })
        .limit(Math.min(Number(input.limit) || 50, 200));
      const search = str(input, "search", 60)?.replace(/[%,()]/g, "");
      if (search) query = query.or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%`);
      const [{ data, error }, scores] = await Promise.all([
        query,
        admin.from("profile_scores").select("profile_id, total_points"),
      ]);
      if (error) throw new Error(error.message);
      const points = new Map((scores.data ?? []).map((s) => [s.profile_id, s.total_points]));
      return data.map((p) => ({
        id: p.id,
        name: [p.first_name, p.last_name].filter(Boolean).join(" ") || "(no name)",
        city: p.city,
        country: p.country,
        strava_linked: p.strava_athlete_id != null,
        points: points.get(p.id) ?? 0,
        hidden_from_leaderboard: p.leaderboard_opt_out,
        joined: p.created_at,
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
    run: async (input) => {
      const words = memberSearchWords(str(input, "query", 200, true)!);
      if (words.length === 0) throw new ToolInputError("query needs at least 2 letters.");
      // Filter by the longest word in the database, by every word here.
      const term = words.reduce((a, b) => (b.length > a.length ? b : a));
      const { data, error } = await createAdminClient()
        .rpc("admin_members")
        .or(["first_name", "last_name", "email", "city"].map((c) => `${c}.ilike.*${term}*`).join(","))
        .order("first_name")
        .limit(200);
      if (error) dbFailure("find_members", error);
      const hits = matchMembers((data ?? []) as MemberRow[], words);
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
    summarize: async (i) => {
      const points = Number(i.points);
      const who = await memberLabel(i.member_id);
      const what = points < 0 ? `Deduct ${-points} pts from ${who}` : `Award +${points} pts to ${who}`;
      return `${what}: “${String(i.reason ?? "").trim()}”`;
    },
    run: async (input, ctx) => {
      const memberId = memberIdOf(input);
      const points = adjustmentPointsOf(input);
      const reason = adjustmentReasonOf(input);
      const admin = createAdminClient();
      const { data, error } = await admin.rpc("admin_adjust_points", {
        p_profile_id: memberId,
        p_points: points,
        p_note: reason,
        p_admin_id: ctx.userId,
      });
      if (error) dbFailure("adjust_points", error);
      switch ((data as { status?: string } | null)?.status) {
        case "adjusted":
          break;
        case "no_profile":
          throw new ToolInputError("No member with that id. Use find_members.");
        case "invalid_points":
          throw new ToolInputError("points must be a whole number from -10000 to 10000, and not 0.");
        case "invalid_note":
          throw new ToolInputError("A reason of at most 300 characters is required.");
        default:
          throw new ToolInputError("The points couldn't be changed. Try again in a minute.");
      }
      revalidateMemberPaths(memberId);
      const name = await memberLabel(memberId);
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
      const admin = createAdminClient();
      const [stats, board] = await Promise.all([
        admin.rpc("get_community_stats"),
        admin.rpc("get_leaderboard", { limit_count: 10 }),
      ]);
      return { stats: stats.data, leaderboard: board.data };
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
    run: async () => {
      const { data, error } = await createAdminClient()
        .from("score_actions")
        .select("*")
        .neq("key", ADMIN_ADJUSTMENT)
        .order("key");
      if (error) throw new Error(error.message);
      return data;
    },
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
    run: async (input) => {
      const key = str(input, "key", 60, true)!;
      if (!/^[a-z0-9_]+$/.test(key)) throw new ToolInputError("key must be snake_case.");
      if (key === ADMIN_ADJUSTMENT) {
        throw new ToolInputError(`${ADMIN_ADJUSTMENT} isn't on the points menu: its points are set per entry with adjust_points.`);
      }
      const row: Record<string, unknown> = { key, updated_at: new Date().toISOString() };
      const points = num(input, "points");
      if (points != null) {
        if (points < 0) throw new ToolInputError("points must be ≥ 0.");
        row.points = Math.round(points);
      }
      if (input.description != null) row.description = str(input, "description", 300) ?? "";
      if (typeof input.is_active === "boolean") row.is_active = input.is_active;
      const admin = createAdminClient();
      const { data: existing } = await admin.from("score_actions").select("key").eq("key", key).maybeSingle();
      if (!existing && row.points == null) throw new ToolInputError("New actions need points.");
      const { error } = existing
        ? await admin.from("score_actions").update(row).eq("key", key)
        : await admin.from("score_actions").insert(row);
      if (error) throw new Error(error.message);
      revalidatePath("/admin/scoring");
      return { key, saved: Object.keys(row).filter((k) => k !== "updated_at") };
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
    run: async () => {
      const { data, error } = await createAdminClient().from("admins").select("email, strava_athlete_id, created_at");
      if (error) throw new Error(error.message);
      return data.map((a) => ({ email: a.email, strava_linked: a.strava_athlete_id != null, since: a.created_at }));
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
    run: async (input) => {
      const email = str(input, "email", 200, true)!.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ToolInputError("Invalid email.");
      const { error } = await createAdminClient().from("admins").insert({ email });
      if (error) throw new Error(error.message);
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
      const admin = createAdminClient();
      // At most 3 seats: match the address exactly here. An ILIKE pattern
      // would let "%" / "_" in the model's input select another seat.
      const { data: seats, error: seatsError } = await admin.from("admins").select("id, email");
      if (seatsError) throw new Error(seatsError.message);
      const seat = (seats ?? []).find((s) => s.email.toLowerCase() === email);
      if (!seat) throw new ToolInputError(`No admin seat for ${email}.`);
      if (seat.id === ctx.seatId) throw new ToolInputError("You can't remove your own seat.");
      const { error } = await admin.from("admins").delete().eq("id", seat.id);
      if (error) throw new Error(error.message);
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
      description: "Add an email to the newsletter (database + Resend list).",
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
      description: "Send one email to one address (e.g. a test or a personal note), in the YRC layout. body uses the same plain-text format as broadcasts.",
      input_schema: obj(
        { to: { type: "string" }, subject: { type: "string" }, body: { type: "string" } },
        ["to", "subject", "body"],
      ),
    },
    summarize: (i) => `Send email "${i.subject}" to ${i.to}`,
    run: (input) =>
      newsletter.sendEmail({
        to: str(input, "to", 200, true)!,
        subject: str(input, "subject", 200, true)!,
        html: withoutUnsubscribePlaceholder(renderNewsletterHtml(str(input, "body", 50_000, true)!)),
      }),
  },
];

export const AGENT_TOOLS = new Map(tools.map((t) => [t.definition.name, t]));

/** The tools bound to one admin's request, in the agent loop's shape. */
export function agentLoopTools(ctx: ToolContext): Map<string, LoopTool> {
  return new Map(
    tools.map((t) => [
      t.definition.name,
      {
        name: t.definition.name,
        description: t.definition.description,
        inputSchema: t.definition.input_schema,
        mutates: t.mutates,
        summarize: t.summarize,
        run: (input: Record<string, unknown>) => t.run(input, ctx),
      },
    ]),
  );
}
