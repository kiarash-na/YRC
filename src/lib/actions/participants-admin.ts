"use server";

import { refresh, revalidatePath } from "next/cache";

import type { Admin } from "@/db/access";
import { eventPeople } from "@/db/events";
import { getProfile, memberList } from "@/db/members";
import * as points from "@/db/points";
import * as db from "@/db/registrations";
import { GENERIC_ERROR, orElse, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { notifyPromotions } from "@/lib/event-emails";
import { compareMembers, memberMatches, memberSearchWords } from "@/lib/members";
import { displayName, type RegistrationStatus } from "@/lib/participants";

/**
 * Admin participant management for one event: register a member (or put
 * them on the waitlist), remove a registration, move between confirmed and
 * waitlist, check in by hand and undo a check-in. Every action re-checks
 * requireAdmin() and runs one function of src/db, which does the work all or
 * nothing and records the admin in the audit columns. Nothing here clears
 * the page cache: free places are asked for when a page opens, and the
 * leaderboards follow within their usual minutes. Results feed <ActionForm> /
 * useRunAction() toasts.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validIds(...ids: string[]): boolean {
  return ids.every((id) => UUID_RE.test(id));
}

async function memberName(as: Admin, profileId: string): Promise<string> {
  return displayName(await getProfile(as, profileId));
}

/** What a database function answered; null when it failed. */
const answerOf = <T>(answer: Promise<T>, what: string): Promise<T | null> => orElse(answer, null, what);

const NOT_FOUND = "That event or member doesn't exist any more.";

/**
 * Register a member for an upcoming event. Full events put them on the
 * waitlist unless `confirm` is set (admin override). With `checkIn`, also
 * checks them in (event day or later).
 */
export async function adminRegisterMember(
  eventId: string,
  profileId: string,
  options: { confirm?: boolean; checkIn?: boolean } = {},
): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!validIds(eventId, profileId)) return { ok: false, error: NOT_FOUND };

  const result = await answerOf(db.adminRegisterMember(admin, eventId, profileId, Boolean(options.confirm)), "adminRegisterMember");
  if (!result) return { ok: false, error: GENERIC_ERROR };

  const name = await memberName(admin, profileId);
  switch (result.status) {
    case "registered":
      break;
    case "already_registered":
      return { ok: false, error: `${name} is already registered.` };
    case "closed":
      return { ok: false, error: "This event is over. Check them in instead." };
    default:
      return { ok: false, error: NOT_FOUND };
  }

  // Free spots go to the waitlist first (register_for_event / admin RPCs
  // promote before counting) — tell the people who just moved up.
  if ((result.promoted ?? 0) > 0) await notifyPromotions(eventId);

  let message =
    result.registration_status === "waitlisted"
      ? `${name} is on the waitlist (#${result.position ?? "?"}) — the event is full`
      : `${name} registered`;

  if (options.checkIn) {
    const checkIn = await answerOf(points.adminCheckIn(admin, eventId, profileId), "adminCheckIn");
    if (checkIn?.status === "checked_in") message = `${name} registered and checked in`;
    else if (checkIn?.status === "not_started") message += " (check-in opens on the event day)";
  }

  refresh();
  return { ok: true, message };
}

/** Remove a member's registration. A freed spot goes to the waitlist. */
export async function adminCancelRegistration(eventId: string, profileId: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!validIds(eventId, profileId)) return { ok: false, error: NOT_FOUND };

  const result = await answerOf(db.adminCancelRegistration(admin, eventId, profileId), "adminCancelRegistration");
  if (!result) return { ok: false, error: GENERIC_ERROR };
  if (result.status === "not_registered") return { ok: false, error: "They weren't registered." };

  const promoted = result.promoted ?? 0;
  if (promoted > 0) await notifyPromotions(eventId);
  refresh();
  const name = await memberName(admin, profileId);
  return {
    ok: true,
    message: promoted
      ? `Removed ${name} — ${promoted} moved up from the waitlist`
      : `Removed ${name}`,
  };
}

/** Move a registration between confirmed and waitlist (overrides capacity). */
export async function adminSetRegistrationStatus(
  eventId: string,
  profileId: string,
  status: RegistrationStatus,
): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!validIds(eventId, profileId) || (status !== "confirmed" && status !== "waitlisted")) {
    return { ok: false, error: NOT_FOUND };
  }

  const result = await answerOf(db.adminSetRegistrationStatus(admin, eventId, profileId, status), "adminSetRegistrationStatus");
  if (!result) return { ok: false, error: GENERIC_ERROR };
  // 0019: a waitlist move only makes sense when the event is full.
  if (result.status === "unlimited") {
    return { ok: false, error: "This event has no capacity, so there's no waitlist. Set a capacity first, or remove them." };
  }
  if (result.status === "has_room") {
    return { ok: false, error: "There's a free spot for them, so they'd move straight back. Lower the capacity first, or remove them." };
  }
  if (result.status !== "updated") return { ok: false, error: "They aren't registered for this event." };

  // Confirming emails them; moving someone back can promote the next in line.
  const promoted = result.promoted ?? 0;
  if (status === "confirmed" || promoted > 0) await notifyPromotions(eventId);
  refresh();
  const name = await memberName(admin, profileId);
  return {
    ok: true,
    message:
      status === "confirmed"
        ? `${name} has a confirmed spot`
        : promoted
          ? `${name} moved to the back of the waitlist — ${promoted} moved up`
          : `${name} moved to the back of the waitlist`,
  };
}

/** Check a member in by hand (event day or later); awards the usual points. */
export async function adminCheckIn(eventId: string, profileId: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!validIds(eventId, profileId)) return { ok: false, error: NOT_FOUND };

  const result = await answerOf(points.adminCheckIn(admin, eventId, profileId), "adminCheckIn");
  if (!result) return { ok: false, error: GENERIC_ERROR };

  const name = await memberName(admin, profileId);
  switch (result.status) {
    case "checked_in":
      refresh();
      return {
        ok: true,
        message: result.points ? `${name} checked in (+${result.points} pts)` : `${name} checked in`,
      };
    case "already_checked_in":
      return { ok: false, error: `${name} is already checked in.` };
    case "not_started":
      return { ok: false, error: "Check-in opens on the event day." };
    default:
      return { ok: false, error: NOT_FOUND };
  }
}

/** Undo a check-in (QR or manual) and the points it earned. */
export async function adminUndoCheckIn(eventId: string, profileId: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!validIds(eventId, profileId)) return { ok: false, error: NOT_FOUND };

  const result = await answerOf(points.adminUndoCheckIn(admin, eventId, profileId), "adminUndoCheckIn");
  if (!result) return { ok: false, error: GENERIC_ERROR };
  if (result.status !== "undone") return { ok: false, error: "They weren't checked in." };

  refresh();
  // Points that were taken back must not stay on the public leaderboards.
  revalidatePath("/");
  revalidatePath("/community");
  const name = await memberName(admin, profileId);
  return {
    ok: true,
    message: result.points_removed
      ? `Check-in undone for ${name} (−${result.points_removed} pts)`
      : `Check-in undone for ${name}`,
  };
}

export interface MemberSearchHit {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  /** Their registration for `eventId`, if one was given and they have one. */
  registration: RegistrationStatus | null;
}

/**
 * Find members by name, email or city (for the "Add participant" picker).
 * At most 10 hits; with `eventId`, each hit says whether they're registered.
 */
export async function searchMembers(query: string, eventId?: string): Promise<MemberSearchHit[]> {
  const { admin } = await requireAdmin();
  // Word by word, like the members list: "Anna Smith" and a pasted
  // "anna@gmail.com" both match (every word in a name, email or city).
  const words = memberSearchWords(String(query ?? "").slice(0, 60));
  if (words.join("").length < 2) return [];

  const all = await orElse(memberList(admin), [], "searchMembers");
  const rows = all
    .filter((row) => memberMatches(row, words))
    .sort(compareMembers("name"))
    .slice(0, 10);

  const registrations = new Map<string, RegistrationStatus>();
  if (eventId && UUID_RE.test(eventId) && rows.length) {
    for (const r of (await eventPeople(admin, eventId)).registrations) registrations.set(r.profile_id, r.status);
  }

  return rows.map((r) => ({
    id: r.id,
    name: displayName(r),
    email: r.email,
    avatarUrl: r.avatar_url,
    registration: registrations.get(r.id) ?? null,
  }));
}
