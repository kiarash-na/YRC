"use server";

import { revalidatePath } from "next/cache";

import { type ActionResult, dbErrorMessage } from "@/lib/action-result";
import { finishFormAction } from "@/lib/actions/form-redirect";
import { requireAdmin } from "@/lib/admin";
import { normalizeEventGallery } from "@/lib/content-shared";
import { notifyPromotions } from "@/lib/event-emails";
import { applyToFollowingWeeks, openWeeklyDates } from "@/lib/event-series";
import { lineLengthKm, parseGpx, simplifyLine } from "@/lib/gpx";
import { isLedgerOnlyAction } from "@/lib/points-ledger";

/**
 * Admin server actions. Every action re-verifies the caller via
 * requireAdmin() before using the service-role client. Actions return an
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
    meeting_point: str(formData, "meeting_point", 200) || null,
    finish_point: str(formData, "finish_point", 200) || null,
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

/** How an events insert/update failure reads in the toast. */
const EVENT_DB_ERRORS = {
  unique: "That slug is already taken. Choose another one.",
  events_duration_minutes_check: "Duration must be between 5 minutes and 3 days.",
  events_distance_km_check: "Distance must be more than 0 km.",
  events_elevation_gain_m_check: "Elevation gain can't be negative.",
};

/** Spots for the event; empty = unlimited (null). */
function capacityField(formData: FormData): number | null {
  const value = Number.parseInt(str(formData, "capacity", 6), 10);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, 10_000) : null;
}

/**
 * After capacity may have grown: move waitlisted members into free spots on
 * these events and email the ones who got in.
 */
async function promoteWaitlists(admin: AdminClient, eventIds: string[]): Promise<void> {
  let promoted = 0;
  for (const id of eventIds) {
    const { data, error } = await admin.rpc("promote_waitlist", { p_event_id: id });
    if (error) console.error("promote_waitlist failed:", error.code, error.message);
    else promoted += Number(data ?? 0);
  }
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

const ROUTE_BUCKET = "event-routes";
const MAX_GPX_BYTES = 4 * 1024 * 1024; // matches the bucket's file_size_limit

type AdminClient = Awaited<ReturnType<typeof requireAdmin>>["admin"];

/**
 * Route columns from the form: a new GPX upload (parsed, simplified and
 * stored in the public `event-routes` bucket) or the "remove route" box.
 * `fields` is {} when the route is untouched. A bad file leaves the route
 * as it was and is reported in `error`, so the rest of the event still
 * saves. When the distance field was left blank, it is filled from the
 * track length.
 */
async function routeFields(
  admin: AdminClient,
  formData: FormData,
  distanceKm: number | null,
): Promise<{ fields: Record<string, unknown>; error?: string }> {
  if (formData.get("route_remove") === "on") {
    return { fields: { route_gpx_path: null, route_line: null } };
  }
  const file = formData.get("route_gpx");
  if (!(file instanceof File) || file.size === 0) return { fields: {} };
  if (file.size > MAX_GPX_BYTES || !/\.gpx$/i.test(file.name)) {
    console.error("route upload rejected:", file.name, file.size);
    return { fields: {}, error: "The route must be a .gpx file of at most 4 MB." };
  }

  const xml = await file.text();
  const line = parseGpx(xml);
  if (line.length < 2) {
    console.error("route upload has no track/route points:", file.name);
    return { fields: {}, error: "That GPX file has no track or route points." };
  }

  const path = `routes/${crypto.randomUUID()}.gpx`;
  const { error } = await admin.storage
    .from(ROUTE_BUCKET)
    .upload(path, xml, { contentType: "application/gpx+xml", upsert: false });
  if (error) {
    console.error("route upload failed:", error.message);
    return { fields: {}, error: "The GPX file couldn't be stored. Try again." };
  }

  return {
    fields: {
      route_gpx_path: path,
      route_line: simplifyLine(line),
      ...(distanceKm == null
        ? { distance_km: Math.round(lineLengthKm(line) * 10) / 10 || null }
        : {}),
    },
  };
}

export async function createEvent(formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const base = eventPayload(formData);
  const route = await routeFields(admin, formData, base.distance_km);
  const payload = { ...base, ...route.fields };
  const { data: event, error } = await admin.from("events").insert(payload).select("id").single();
  if (error || !event) {
    console.error("createEvent failed:", error?.message);
    return { ok: false, error: `Couldn't create the event. ${dbErrorMessage(error, EVENT_DB_ERRORS)}` };
  }

  // every event gets a QR check-in token
  const { error: tokenError } = await admin.from("event_checkin_tokens").insert({ event_id: event.id });
  if (tokenError) console.error("createEvent QR token failed:", tokenError.message);
  // A weekly run opens its next six weeks straight away.
  if (payload.recurrence === "weekly") await openWeeklyDates();

  revalidateEventPaths(payload.slug);
  const redirectTo = "/admin/events";
  if (route.error) {
    return finishFormAction(formData, { ok: false, error: `Event created without its route. ${route.error}`, redirectTo });
  }
  if (tokenError) {
    return finishFormAction(formData, {
      ok: false,
      error: "Event created without a QR code. Add one with New QR on the event.",
      redirectTo,
    });
  }
  return finishFormAction(formData, { ok: true, message: "Event created", redirectTo });
}

export async function updateEvent(eventId: string, formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const base = eventPayload(formData);
  const route = await routeFields(admin, formData, base.distance_km);
  const payload = { ...base, ...route.fields };
  const { error } = await admin.from("events").update(payload).eq("id", eventId);
  if (error) {
    console.error("updateEvent failed:", error.message);
    return { ok: false, error: `Couldn't save the event. ${dbErrorMessage(error, EVENT_DB_ERRORS)}` };
  }
  // Weekly run: carry the edit to the following weeks (on by default in the
  // form), then make sure six weeks are open (e.g. it was just made weekly).
  const following =
    formData.get("apply_to_following") === "on" ? await applyToFollowingWeeks(eventId) : [];
  if (payload.recurrence === "weekly") await openWeeklyDates();
  if ("capacity" in payload) {
    const { data: weeks } = following.length
      ? await admin.from("events").select("id").in("slug", following)
      : { data: [] as { id: string }[] };
    await promoteWaitlists(admin, [eventId, ...(weeks ?? []).map((w) => w.id)]);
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
  const { data: event } = await admin.from("events").select("slug, title").eq("id", eventId).single();
  const { error } = await admin.from("events").delete().eq("id", eventId);
  if (error) {
    console.error("deleteEvent failed:", error.message);
    return { ok: false, error: `Couldn't delete the event. ${dbErrorMessage(error)}` };
  }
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
  const { data: source, error: readError } = await admin
    .from("events")
    .select("*")
    .eq("id", eventId)
    .single();
  if (readError || !source) {
    console.error("duplicateEvent failed:", readError?.message ?? "event not found");
    return { ok: false, error: `Couldn't duplicate the event. ${dbErrorMessage(readError)}` };
  }

  // find a free slug: <slug>-copy, <slug>-copy-2, …
  const baseSlug = `${source.slug}-copy`.slice(0, 190);
  let slug = baseSlug;
  for (let i = 2; ; i += 1) {
    const { data: clash } = await admin.from("events").select("id").eq("slug", slug).maybeSingle();
    if (!clash) break;
    slug = `${baseSlug}-${i}`;
  }

  const rest: Record<string, unknown> = { ...source };
  delete rest.id;
  delete rest.created_at;
  delete rest.updated_at;
  const { data: created, error } = await admin
    .from("events")
    .insert({ ...rest, slug, title: `${source.title} (copy)`.slice(0, 200), is_past: false })
    .select("id, slug")
    .single();
  if (error || !created) {
    console.error("duplicateEvent failed:", error?.message);
    return { ok: false, error: `Couldn't duplicate the event. ${dbErrorMessage(error, EVENT_DB_ERRORS)}` };
  }

  const { error: tokenError } = await admin.from("event_checkin_tokens").insert({ event_id: created.id });
  if (tokenError) console.error("duplicateEvent QR token failed:", tokenError.message);
  revalidateEventPaths(created.slug);
  const redirectTo = `/admin/events/${created.id}`;
  if (tokenError) {
    return finishFormAction(formData, { ok: false, error: "Copy created without a QR code. Add one with New QR.", redirectTo });
  }
  return finishFormAction(formData, { ok: true, message: "Copy created — update its title, slug and dates", redirectTo });
}

// --------------------------------------------------------------------------
// QR check-in tokens
// --------------------------------------------------------------------------

export async function setCheckinTokenActive(tokenId: string, isActive: boolean): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const { error } = await admin
    .from("event_checkin_tokens")
    .update({ is_active: isActive })
    .eq("id", tokenId);
  if (error) {
    console.error("setCheckinTokenActive failed:", error.message);
    return {
      ok: false,
      error: `Couldn't ${isActive ? "enable" : "disable"} the QR code. ${dbErrorMessage(error)}`,
    };
  }
  revalidatePath("/admin/events");
  return { ok: true, message: isActive ? "QR code enabled" : "QR code disabled" };
}

export async function createCheckinToken(eventId: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const { error } = await admin.from("event_checkin_tokens").insert({ event_id: eventId });
  if (error) {
    console.error("createCheckinToken failed:", error.message);
    return { ok: false, error: `Couldn't create a QR code. ${dbErrorMessage(error)}` };
  }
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

  const { error } = await admin
    .from("score_actions")
    .update({ points })
    .eq("key", key);
  if (error) {
    console.error("updateScoreAction failed:", error.message);
    return { ok: false, error: `Couldn't save ${key}. ${dbErrorMessage(error)}` };
  }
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

  const { error } = await admin
    .from("score_actions")
    .insert({ key, points, description });
  if (error) {
    console.error("createScoreAction failed:", error.message);
    return {
      ok: false,
      error: `Couldn't add the action. ${dbErrorMessage(error, { unique: `There's already an action called ${key}.` })}`,
    };
  }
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

  const { error } = await admin.from("admins").insert({ email });
  if (error) {
    console.error("addAdminSeat failed:", error.message);
    return {
      ok: false,
      error: `Couldn't add the seat. ${dbErrorMessage(error, {
        unique: "That email already has a seat.",
        raised: "All 3 admin seats are taken. Remove one first.",
      })}`,
    };
  }
  revalidatePath("/admin/admins");
  return { ok: true, message: `Seat added for ${email}` };
}

export async function linkAdminSeat(seatId: string, formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const athleteId = Number(str(formData, "strava_athlete_id", 20));
  if (!Number.isInteger(athleteId) || athleteId <= 0) {
    return { ok: false, error: "The Strava athlete ID is a number, e.g. 12345678." };
  }

  const { error } = await admin
    .from("admins")
    .update({ strava_athlete_id: athleteId })
    .eq("id", seatId);
  if (error) {
    console.error("linkAdminSeat failed:", error.message);
    return {
      ok: false,
      error: `Couldn't link the athlete. ${dbErrorMessage(error, {
        unique: "That athlete is already linked to another seat.",
      })}`,
    };
  }
  revalidatePath("/admin/admins");
  return { ok: true, message: `Strava athlete #${athleteId} linked` };
}

export async function removeAdminSeat(seatId: string): Promise<ActionResult> {
  const { admin, seat: mySeat } = await requireAdmin();

  // never let an admin remove the seat they are currently using
  if (seatId === mySeat.id) return { ok: false, error: "You can't remove the seat you're signed in with." };

  const { error } = await admin.from("admins").delete().eq("id", seatId);
  if (error) {
    console.error("removeAdminSeat failed:", error.message);
    return { ok: false, error: `Couldn't remove the seat. ${dbErrorMessage(error)}` };
  }
  revalidatePath("/admin/admins");
  return { ok: true, message: "Seat removed" };
}
