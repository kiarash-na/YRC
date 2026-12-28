"use server";

import { revalidatePath } from "next/cache";

import type { Admin } from "@/db/access";
import { getEvent } from "@/db/events";
import * as db from "@/db/members";
import { adminAdjustPoints, type AdjustResult } from "@/db/points";
import { promoteWaitlist } from "@/db/registrations";
import { type ActionResult, dbErrorMessage, failureOf, GENERIC_ERROR } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { adminCancelRegistration, adminRegisterMember } from "@/lib/actions/participants-admin";
import { notifyPromotions } from "@/lib/event-emails";
import { holdsAdminSeat, upcomingConfirmedEvents } from "@/lib/member-account";
import { berlinToday, isEventOver, UUID_RE } from "@/lib/members";
import { displayName } from "@/lib/participants";
import { parsePointsAdjustment } from "@/lib/points-ledger";

/**
 * Admin member management. Every action re-checks requireAdmin() before
 * touching anything, validates its input, and returns an
 * ActionResult for the UI to toast (src/lib/action-result.ts).
 */

const NOT_FOUND = "Member not found.";

/** "Blocked until unblocked": 100 years. */
const BLOCK_MS = 876_000 * 3_600_000;

function str(formData: FormData, key: string, max: number): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function revalidateMemberPaths(profileId: string | null) {
  revalidatePath("/admin/members");
  // null after a delete: re-rendering the deleted member's own page (the one
  // the admin is on) would flash a 404 before the client moves to the list.
  if (profileId) revalidatePath(`/admin/members/${profileId}`);
  // Names and points show on the public leaderboards.
  revalidatePath("/");
  revalidatePath("/community");
}

/**
 * Whether the member holds an admin seat. Same matching as requireAdmin():
 * linked Strava athlete or seat email — here any email, confirmed or not,
 * so the guard errs on the side of refusing.
 */
async function holdsSeat(as: Admin, profile: { id: string; strava_athlete_id: number | null }): Promise<boolean> {
  const [login, seatRows] = await Promise.all([db.getLogin(as, profile.id), db.seats(as)]);
  return holdsAdminSeat(seatRows, { athleteId: profile.strava_athlete_id, email: login?.email });
}

/** Edit the member's public profile fields (name and location). */
export async function updateMember(profileId: string, formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!UUID_RE.test(profileId)) return { ok: false, error: NOT_FOUND };
  const problem = await failureOf("updateMember", () =>
    db.updateProfile(admin, profileId, {
      first_name: str(formData, "first_name", 100),
      last_name: str(formData, "last_name", 100),
      city: str(formData, "city", 100) || null,
      country: str(formData, "country", 100) || null,
    }),
  );
  if (problem) return { ok: false, error: `Couldn't save the profile. ${problem}` };
  revalidateMemberPaths(profileId);
  return { ok: true, message: "Profile saved" };
}

/** Show or hide the member on the public leaderboards. */
export async function setMemberLeaderboardHidden(
  profileId: string,
  hidden: boolean,
): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!UUID_RE.test(profileId) || typeof hidden !== "boolean") return { ok: false, error: NOT_FOUND };
  const problem = await failureOf("setMemberLeaderboardHidden", () =>
    db.updateProfile(admin, profileId, { leaderboard_opt_out: hidden }),
  );
  if (problem) return { ok: false, error: `Couldn't change the leaderboard setting. ${problem}` };
  revalidateMemberPaths(profileId);
  return { ok: true, message: hidden ? "Hidden from the leaderboards" : "Shown on the leaderboards" };
}

/**
 * Award (positive) or deduct (negative) points with a reason the member sees
 * in their points history. Form fields: direction (add | deduct), amount
 * (1–10,000), note (required, ≤ 300 chars). adminAdjustPoints()
 * records the admin in score_entries.created_by.
 */
export async function adjustMemberPoints(profileId: string, formData: FormData): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!UUID_RE.test(profileId)) return { ok: false, error: NOT_FOUND };

  const parsed = parsePointsAdjustment({
    direction: formData.get("direction"),
    amount: formData.get("amount"),
    note: formData.get("note"),
  });
  if (!parsed.ok) return { ok: false, error: parsed.error };

  let answer: AdjustResult;
  try {
    answer = await adminAdjustPoints(admin, profileId, parsed.points, parsed.note);
  } catch (error) {
    console.error("adjustMemberPoints failed:", error);
    return { ok: false, error: `Couldn't adjust the points. ${dbErrorMessage(error)}` };
  }

  switch (answer.status) {
    case "adjusted":
      break;
    case "invalid_points":
      return { ok: false, error: "Points must be a whole number from 1 to 10,000." };
    case "invalid_note":
      return { ok: false, error: "Add a reason of up to 300 characters." };
    case "no_profile":
      return { ok: false, error: NOT_FOUND };
    default:
      return { ok: false, error: GENERIC_ERROR };
  }

  revalidateMemberPaths(profileId);
  const amount = Math.abs(parsed.points);
  const unit = amount === 1 ? "point" : "points";
  return {
    ok: true,
    message: parsed.points > 0 ? `Added ${amount} ${unit}` : `Deducted ${amount} ${unit}`,
  };
}

/**
 * Block or unblock the member's sign-in (and end their open sessions). Blocking keeps
 * all their data; they just can't sign in until unblocked. Blocking is
 * refused for the caller's own account and for admin seat holders (same rule
 * as deleteMember); unblocking is always allowed.
 */
export async function setMemberBlocked(profileId: string, blocked: boolean): Promise<ActionResult> {
  const { admin, user } = await requireAdmin();
  if (!UUID_RE.test(profileId) || typeof blocked !== "boolean") return { ok: false, error: NOT_FOUND };

  const profile = await db.getProfile(admin, profileId);
  if (!profile) return { ok: false, error: NOT_FOUND };

  if (blocked) {
    if (profileId === user.id) return { ok: false, error: "You can't block your own account." };
    if (await holdsSeat(admin, profile)) {
      return { ok: false, error: "This member holds an admin seat. Remove the seat under Admins first." };
    }
  }

  if (await failureOf("setMemberBlocked", () => db.setBlocked(admin, profileId, blocked ? new Date(Date.now() + BLOCK_MS) : null))) {
    return { ok: false, error: blocked ? "Couldn't block this member. Try again." : "Couldn't unblock this member. Try again." };
  }

  revalidateMemberPaths(profileId);
  const name = displayName(profile);
  return { ok: true, message: blocked ? `Blocked ${name} from signing in` : `${name} can sign in again` };
}

/**
 * "Register for an event" on the member page: form fields event_id and
 * confirm ("Confirm even if full"). Reuses adminRegisterMember (capacity →
 * waitlist unless confirmed).
 */
export async function registerMemberForEvent(profileId: string, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  if (!UUID_RE.test(profileId)) return { ok: false, error: NOT_FOUND };
  const eventId = str(formData, "event_id", 36);
  if (!UUID_RE.test(eventId)) return { ok: false, error: "Choose an event first." };

  return adminRegisterMember(eventId, profileId, { confirm: formData.get("confirm") === "on" });
}

/**
 * Remove one of the member's bookings for an upcoming event (past bookings
 * stay on record). Reuses adminCancelRegistration, which hands a freed spot
 * to the waitlist.
 */
export async function removeMemberBooking(profileId: string, eventId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!UUID_RE.test(profileId) || !UUID_RE.test(eventId)) return { ok: false, error: NOT_FOUND };

  const event = await getEvent({ id: eventId });
  if (!event) return { ok: false, error: "That event doesn't exist any more." };
  if (isEventOver(event, berlinToday())) {
    return { ok: false, error: "This event is over. Past bookings stay on record." };
  }

  return adminCancelRegistration(eventId, profileId);
}

/**
 * Permanently delete a member: removes their account, which cascades to
 * the profile, Strava tokens, points ledger, registrations and check-ins.
 * Confirmed spots they held on upcoming events then go to the waitlist.
 * Refused for the caller's own account and for anyone holding an admin seat
 * (remove the seat first). `confirmation` must equal the member's display
 * name, or "DELETE" when they have no name.
 */
export async function deleteMember(
  profileId: string,
  confirmation: string,
): Promise<ActionResult> {
  const { admin, user } = await requireAdmin();
  if (!UUID_RE.test(profileId)) return { ok: false, error: NOT_FOUND };

  if (profileId === user.id) {
    return { ok: false, error: "You can't delete your own account here." };
  }

  const profile = await db.getProfile(admin, profileId);
  if (!profile) return { ok: false, error: NOT_FOUND };

  const expected = `${profile.first_name} ${profile.last_name}`.trim() || "DELETE";
  if (String(confirmation ?? "").trim() !== expected) {
    return { ok: false, error: `Type "${expected}" exactly to confirm.` };
  }

  if (await holdsSeat(admin, profile)) {
    return {
      ok: false,
      error: "This member holds an admin seat. Remove the seat under Admins first.",
    };
  }

  // Their confirmed spots on upcoming events, freed by the delete below.
  let freed: { id: string; slug: string }[];
  try {
    freed = upcomingConfirmedEvents(await db.memberRegistrations(admin, profileId), berlinToday());
  } catch (error) {
    console.error("deleteMember: loading registrations failed:", error);
    return { ok: false, error: GENERIC_ERROR };
  }

  if (await failureOf("deleteMember", () => db.deleteMember(admin, profileId))) {
    return { ok: false, error: "Couldn't delete this member. Try again." };
  }

  // Hand the freed spots to the waitlist, then tell whoever moved up.
  for (const event of freed) {
    if (await failureOf("deleteMember: promoteWaitlist", () => promoteWaitlist(admin, event.id))) continue;
    await notifyPromotions(event.id);
  }

  revalidateMemberPaths(null);
  return {
    ok: true,
    message: expected === "DELETE" ? "Member deleted" : `Deleted ${expected}`,
    redirectTo: "/admin/members",
  };
}
