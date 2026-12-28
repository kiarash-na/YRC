"use server";

import { revalidatePath } from "next/cache";

import type { Admin } from "@/db/access";
import * as db from "@/db/events";
import { addSeat, linkSeat, removeSeat } from "@/db/members";
import { addScoreAction, updateScoreAction as saveScoreAction } from "@/db/points";
import { promoteWaitlist } from "@/db/registrations";
import { type ActionResult, dbErrorMessage, failureOf, GENERIC_ERROR, orElse } from "@/lib/action-result";
import { finishFormAction } from "@/lib/actions/form-redirect";
import { requireAdmin } from "@/lib/admin";
import { normalizeEventGallery } from "@/lib/content-shared";
import { notifyPromotions } from "@/lib/event-emails";
import { EVENT_DB_ERRORS, validDate } from "@/lib/agent/event-input";
import { applyToFollowingWeeks, openWeeklyDates } from "@/lib/event-series";
import { storeGpxRoute } from "@/lib/event-route";
import { isLedgerOnlyAction } from "@/lib/points-ledger";

/**
 * Admin server actions. Every action re-verifies the caller via
 * requireAdmin(), whose `admin` the queries in src/db ask for. Actions return an
 * ActionResult (src/lib/action-result.ts) for <ActionForm> to toast:
 * failures are logged server-side and reported as a human message; actions
 * that move the admin on (create, delete, duplicate) return `redirectTo`
 * instead of calling redirect().
 */

function str(formData: FormData, key: string, max = 500): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function revalidateEventPaths(slug?: string) {
  revalidatePath("/");
  revalidatePath("/events");
  revalidatePath("/events/all");
  revalidatePath("/events/past");
  if (slug) revalidatePath(`/events/${slug}`);
  revalidatePath("/admin/events");
}

// --------------------------------------------------------------------------
// Events
// --------------------------------------------------------------------------

function eventPayload(formData: FormData) {
  const endDate = str(formData, "end_date");
  const recurrence = str(formData, "recurrence", 20);
  const startTime = str(formData, "start_time", 8);
  const durationMinutes = Number.parseInt(str(formData, "duration_minutes", 10), 10);
  const elevationGain = Number.parseInt(str(formData, "elevation_gain_m", 10), 10);
  // Number("") is 0 — guard the empty input explicitly so it stays null
  // (and 0 would violate the distance_km > 0 CHECK anyway).
  const distanceRaw = str(formData, "distance_km", 10);
  const distanceKm = distanceRaw === "" ? Number.NaN : Number(distanceRaw);
  return {
    slug: str(formData, "slug", 200),
    title: str(formData, "title", 200),
    excerpt: str(formData, "excerpt", 500),
    cover: str(formData, "cover", 500),
    event_date: str(formData, "event_date", 10),
    end_date: endDate || null,
    location: str(formData, "location", 200),
    city: str(formData, "city", 100),
    category: str(formData, "category", 20),
    registration_url: str(formData, "registration_url", 500) || null,
    recurrence: recurrence === "weekly" ? "weekly" : null,
    start_time: /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(startTime) ? startTime : null,
    duration_minutes: Number.isNaN(durationMinutes) ? null : durationMinutes,
    meeting_point: str(formData, "meeting_point", 500).replace(/\r\n?/g, "\n") || null,
    finish_point: str(formData, "finish_point", 500).replace(/\r\n?/g, "\n") || null,
    distance_km: Number.isNaN(distanceKm) ? null : distanceKm,
    // Only forms that show the Capacity field send it; others keep the value.
    ...(formData.has("capacity") ? { capacity: capacityField(formData) } : {}),
    elevation_gain_m: Number.isNaN(elevationGain) ? null : elevationGain,
    route_notes: str(formData, "route_notes", 500) || null,
    what_to_bring: str(formData, "what_to_bring", 500) || null,
    coach_tips: str(formData, "coach_tips", 500) || null,
    overview: str(formData, "overview", 2000) || null,
    gallery: galleryField(formData),
    body: str(formData, "body", 100_000),
  };
}

/** Days like 30 February, which the database takes. An empty date is the database's to refuse. */
function noSuchDay(payload: { event_date: string; end_date: string | null }): string | null {
  const wrong = [payload.event_date, payload.end_date].find((date) => date && !validDate(date));
  return wrong ? `${wrong} isn't a day in the calendar.` : null;
}

/** Spots for the event; empty = unlimited (null). */
function capacityField(formData: FormData): number | null {
  const value = Number.parseInt(str(formData, "capacity", 6), 10);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, 10_000) : null;
}

/**
 * After capacity may have grown: move waitlisted members into free spots on
 * these events and email the ones who got in, with the `promoted` ones before.
 */
async function promoteWaitlists(as: Admin, eventIds: string[], promoted: number): Promise<void> {
  for (const id of eventIds) promoted += await orElse(promoteWaitlist(as, id), 0, "promoteWaitlist");
  if (promoted > 0) await notifyPromotions();
}

/** The gallery editor posts its list as JSON in one hidden field. */
function galleryField(formData: FormData) {
  try {
    return normalizeEventGallery(JSON.parse(str(formData, "gallery", 50_000) || "[]"));
  } catch {
    return [];
  }
}

/**
 * Route columns from the form: a new GPX upload (parsed, simplified and
 * stored in our file bucket, src/lib/event-route.ts) or the
 * "remove route" box. `fields` is {} when the route is untouched. A bad file
 * leaves the route as it was and is reported in `error`, so the rest of the
 * event still saves. When the distance field was left blank, it is filled
 * from the track length.
 */
async function routeFields(
  formData: FormData,
  distanceKm: number | null,
): Promise<{ fields: Record<string, unknown>; error?: string }> {
  if (formData.get("route_remove") === "on") {
    return { fields: { route_gpx_path: null, route_line: null } };
  }
  const file = formData.get("route_gpx");
  if (!(file instanceof File) || file.size === 0) return { fields: {} };
  const stored = await storeGpxRoute(file);
  if (!stored.ok) return { fields: {}, error: stored.error };
  return {
    fields: {
      route_gpx_path: stored.route.path,
      route_line: stored.route.line,
      ...(distanceKm == null ? { distance_km: stored.route.km } : {}),
    },
  };
}

export async function createEvent(formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const base = eventPayload(formData);
  const wrongDay = noSuchDay(base);
  if (wrongDay) return { ok: false, error: `Couldn't create the event. ${wrongDay}` };
  const route = await routeFields(formData, base.distance_km);
  const payload = { ...base, ...route.fields };
  // Comes with its QR check-in code.
  const problem = await failureOf("createEvent", () => db.createEvent(admin, payload), EVENT_DB_ERRORS);
  if (problem) return { ok: false, error: `Couldn't create the event. ${problem}` };

  // A weekly run opens its next six weeks straight away.
  if (payload.recurrence === "weekly") await openWeeklyDates(admin);

  revalidateEventPaths(payload.slug);
  const redirectTo = "/admin/events";
  if (route.error) {
    return finishFormAction(formData, { ok: false, error: `Event created without its route. ${route.error}`, redirectTo });
  }
  return finishFormAction(formData, { ok: true, message: "Event created", redirectTo });
}

export async function updateEvent(eventId: string, formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const base = eventPayload(formData);
  const wrongDay = noSuchDay(base);
  if (wrongDay) return { ok: false, error: `Couldn't save the event. ${wrongDay}` };
  const route = await routeFields(formData, base.distance_km);
  const payload = { ...base, ...route.fields };
  let promoted = 0;
  const problem = await failureOf(
    "updateEvent",
    async () => {
      ({ promoted } = await db.updateEvent(admin, eventId, payload));
    },
    EVENT_DB_ERRORS,
  );
  if (problem) return { ok: false, error: `Couldn't save the event. ${problem}` };
  // Weekly run: carry the edit to the following weeks (on by default in the
  // form), then make sure six weeks are open (e.g. it was just made weekly).
  const following =
    formData.get("apply_to_following") === "on" ? await applyToFollowingWeeks(admin, eventId) : [];
  if (payload.recurrence === "weekly") await openWeeklyDates(admin);
  if ("capacity" in payload) {
    const weeks = following.length ? await db.listEvents({ slugs: following }) : [];
    await promoteWaitlists(admin, weeks.map((week) => week.id), promoted);
  }
  revalidateEventPaths(payload.slug);
  if (route.error) return { ok: false, error: `Event saved, but not its new route. ${route.error}` };
  return {
    ok: true,
    message: following.length
      ? `Event saved, also for the ${following.length} following week${following.length === 1 ? "" : "s"}`
      : "Event saved",
  };
}

export async function deleteEvent(eventId: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const event = await db.getEvent({ id: eventId });
  const problem = await failureOf("deleteEvent", () => db.deleteEvent(admin, eventId));
  if (problem) return { ok: false, error: `Couldn't delete the event. ${problem}` };
  revalidateEventPaths(event?.slug);
  return {
    ok: true,
    message: event?.title ? `Deleted “${event.title}”` : "Event deleted",
    redirectTo: "/admin/events",
  };
}

/**
 * Clone an event row (all content fields; NOT QR tokens or attendance).
 * The copy gets a "-copy" slug suffix (numbered if taken) and one fresh QR
 * check-in token, matching createEvent behaviour. Dates are copied as-is —
 * the admin edits them afterwards.
 */
export async function duplicateEvent(eventId: string, formData?: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const source = await db.getEvent({ id: eventId });
  if (!source) return { ok: false, error: `Couldn't duplicate the event. ${GENERIC_ERROR}` };

  // find a free slug: <slug>-copy, <slug>-copy-2, …
  const baseSlug = `${source.slug}-copy`.slice(0, 190);
  let slug = baseSlug;
  for (let i = 2; ; i += 1) {
    if (!(await db.getEvent({ slug }))) break;
    slug = `${baseSlug}-${i}`;
  }

  const rest: Record<string, unknown> = { ...source };
  delete rest.id;
  delete rest.created_at;
  delete rest.updated_at;
  let created: { id: string; slug: string };
  try {
    created = await db.createEvent(admin, { ...rest, slug, title: `${source.title} (copy)`.slice(0, 200), is_past: false });
  } catch (error) {
    console.error("duplicateEvent failed:", error);
    return { ok: false, error: `Couldn't duplicate the event. ${dbErrorMessage(error, EVENT_DB_ERRORS)}` };
  }
  revalidateEventPaths(created.slug);
  const redirectTo = `/admin/events/${created.id}`;
  return finishFormAction(formData, { ok: true, message: "Copy created — update its title, slug and dates", redirectTo });
}

// --------------------------------------------------------------------------
// QR check-in tokens
// --------------------------------------------------------------------------

export async function setCheckinTokenActive(tokenId: string, isActive: boolean): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const problem = await failureOf("setCheckinTokenActive", () => db.setCheckinTokenActive(admin, tokenId, isActive));
  if (problem) return { ok: false, error: `Couldn't ${isActive ? "enable" : "disable"} the QR code. ${problem}` };
  revalidatePath("/admin/events");
  return { ok: true, message: isActive ? "QR code enabled" : "QR code disabled" };
}

export async function createCheckinToken(eventId: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const problem = await failureOf("createCheckinToken", () => db.addCheckinToken(admin, eventId));
  if (problem) return { ok: false, error: `Couldn't create a QR code. ${problem}` };
  revalidatePath("/admin/events");
  return { ok: true, message: "New QR code created" };
}

// --------------------------------------------------------------------------
// Scoring
// --------------------------------------------------------------------------

const pointsLabel = (points: number) => `${points} point${points === 1 ? "" : "s"}`;

export async function updateScoreAction(key: string, formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  // Ledger-only keys (admin_adjustment) are priced per entry on the member
  // page; a price here would never apply, and must stay 0.
  if (isLedgerOnlyAction(key)) {
    return { ok: false, error: "Manual adjustments have no fixed price. Set the points per entry on a member's page." };
  }
  const points = Number(formData.get("points"));
  if (!Number.isInteger(points) || points < 0) {
    return { ok: false, error: "Points must be a whole number of 0 or more." };
  }

  const problem = await failureOf("updateScoreAction", () => saveScoreAction(admin, key, { points }));
  if (problem) return { ok: false, error: `Couldn't save ${key}. ${problem}` };
  revalidatePath("/admin/scoring");
  return { ok: true, message: `${key} is now worth ${pointsLabel(points)}` };
}

export async function createScoreAction(formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const key = str(formData, "key", 50).toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const points = Number(formData.get("points"));
  const description = str(formData, "description", 300);
  if (!key || !Number.isInteger(points) || points < 0) {
    return { ok: false, error: "Give the action a key and a whole number of points (0 or more)." };
  }

  const problem = await failureOf("createScoreAction", () => addScoreAction(admin, { key, points, description }), {
    unique: `There's already an action called ${key}.`,
  });
  if (problem) return { ok: false, error: `Couldn't add the action. ${problem}` };
  revalidatePath("/admin/scoring");
  return { ok: true, message: `Added ${key} (${pointsLabel(points)})` };
}

// --------------------------------------------------------------------------
// Admin seats (the DB trigger enforces max 3)
// --------------------------------------------------------------------------

export async function addAdminSeat(formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const email = str(formData, "email", 200).toLowerCase();
  if (!email || !email.includes("@")) return { ok: false, error: "Enter a valid email address." };

  const problem = await failureOf("addAdminSeat", () => addSeat(admin, email), {
    unique: "That email already has a seat.",
    raised: "All 3 admin seats are taken. Remove one first.",
  });
  if (problem) return { ok: false, error: `Couldn't add the seat. ${problem}` };
  revalidatePath("/admin/admins");
  return { ok: true, message: `Seat added for ${email}` };
}

export async function linkAdminSeat(seatId: string, formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const athleteId = Number(str(formData, "strava_athlete_id", 20));
  if (!Number.isInteger(athleteId) || athleteId <= 0) {
    return { ok: false, error: "The Strava athlete ID is a number, e.g. 12345678." };
  }

  const problem = await failureOf("linkAdminSeat", () => linkSeat(admin, seatId, athleteId), {
    unique: "That athlete is already linked to another seat.",
  });
  if (problem) return { ok: false, error: `Couldn't link the athlete. ${problem}` };
  revalidatePath("/admin/admins");
  return { ok: true, message: `Strava athlete #${athleteId} linked` };
}

export async function removeAdminSeat(seatId: string): Promise<ActionResult> {
  const { admin, seat: mySeat } = await requireAdmin();

  // never let an admin remove the seat they are currently using
  if (seatId === mySeat.id) return { ok: false, error: "You can't remove the seat you're signed in with." };

  const problem = await failureOf("removeAdminSeat", () => removeSeat(admin, seatId));
  if (problem) return { ok: false, error: `Couldn't remove the seat. ${problem}` };
  revalidatePath("/admin/admins");
  return { ok: true, message: "Seat removed" };
}
