"use server";

import { revalidatePath } from "next/cache";

import { GENERIC_ERROR, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { notifyPromotions } from "@/lib/event-emails";
import { memberSearchOr, memberSearchWords } from "@/lib/members";
import { displayName, type RegistrationStatus } from "@/lib/participants";

/**
 * Admin participant management for one event: register a member (or put
 * them on the waitlist), remove a registration, move between confirmed and
 * waitlist, check in by hand and undo a check-in. Every action re-checks
 * requireAdmin() and runs one service-role-only database function
 * (supabase/migrations/0014), which does the work in a single transaction
 * and records the admin in the audit columns. Results feed <ActionForm> /
 * useRunAction() toasts.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Admin = Awaited<ReturnType<typeof requireAdmin>>["admin"];
type RpcResult = { status?: string; registration_status?: RegistrationStatus; position?: number | null; points?: number; points_removed?: number; promoted?: number };

function validIds(...ids: string[]): boolean {
  return ids.every((id) => UUID_RE.test(id));
}

async function memberName(admin: Admin, profileId: string): Promise<string> {
  const { data } = await admin.from("profiles").select("first_name, last_name").eq("id", profileId).maybeSingle();
  return displayName(data ?? null);
}

/** Pages that show participants, counts, points or the member. */
async function revalidateParticipantPaths(admin: Admin, eventId: string, profileId: string) {
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/admin/events");
  revalidatePath("/admin");
  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/admin/members");
  // Leaderboards (points, events attended) and the public event page.
  revalidatePath("/");
  revalidatePath("/community");
  const { data } = await admin.from("events").select("slug").eq("id", eventId).maybeSingle();
  if (data?.slug) revalidatePath(`/events/${data.slug}`);
}

async function rpc(admin: Admin, fn: string, args: Record<string, unknown>): Promise<RpcResult | null> {
  const { data, error } = await admin.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed:`, error.code, error.message);
    return null;
  }
  return (data ?? {}) as RpcResult;
}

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
  const { admin, user } = await requireAdmin();
  if (!validIds(eventId, profileId)) return { ok: false, error: NOT_FOUND };

  const result = await rpc(admin, "admin_register_member", {
    p_event_id: eventId,
    p_profile_id: profileId,
    p_admin_id: user.id,
    p_confirm: Boolean(options.confirm),
  });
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
    const checkIn = await rpc(admin, "admin_check_in", {
      p_event_id: eventId,
      p_profile_id: profileId,
      p_admin_id: user.id,
    });
    if (checkIn?.status === "checked_in") message = `${name} registered and checked in`;
    else if (checkIn?.status === "not_started") message += " (check-in opens on the event day)";
  }

  await revalidateParticipantPaths(admin, eventId, profileId);
  return { ok: true, message };
}

/** Remove a member's registration. A freed spot goes to the waitlist. */
export async function adminCancelRegistration(eventId: string, profileId: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  if (!validIds(eventId, profileId)) return { ok: false, error: NOT_FOUND };

  const result = await rpc(admin, "admin_cancel_registration", {
    p_event_id: eventId,
    p_profile_id: profileId,
  });
  if (!result) return { ok: false, error: GENERIC_ERROR };
  if (result.status === "not_registered") return { ok: false, error: "They weren't registered." };

  const promoted = result.promoted ?? 0;
  if (promoted > 0) await notifyPromotions(eventId);
  await revalidateParticipantPaths(admin, eventId, profileId);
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

  const result = await rpc(admin, "admin_set_registration_status", {
    p_event_id: eventId,
    p_profile_id: profileId,
    p_status: status,
  });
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
  await revalidateParticipantPaths(admin, eventId, profileId);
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
  const { admin, user } = await requireAdmin();
  if (!validIds(eventId, profileId)) return { ok: false, error: NOT_FOUND };

  const result = await rpc(admin, "admin_check_in", {
    p_event_id: eventId,
    p_profile_id: profileId,
    p_admin_id: user.id,
  });
  if (!result) return { ok: false, error: GENERIC_ERROR };

  const name = await memberName(admin, profileId);
  switch (result.status) {
    case "checked_in":
      await revalidateParticipantPaths(admin, eventId, profileId);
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

  const result = await rpc(admin, "admin_undo_check_in", {
    p_event_id: eventId,
    p_profile_id: profileId,
  });
  if (!result) return { ok: false, error: GENERIC_ERROR };
  if (result.status !== "undone") return { ok: false, error: "They weren't checked in." };

  await revalidateParticipantPaths(admin, eventId, profileId);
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

  let search = admin.rpc("admin_members");
  for (const or of memberSearchOr(words)) search = search.or(or);
  const { data, error } = await search.order("first_name").limit(10);
  if (error) {
    console.error("searchMembers failed:", error.code, error.message);
    return [];
  }

  const rows = (data ?? []) as {
    id: string;
    first_name: string | null;
    last_name: string | null;
    avatar_url: string | null;
    email: string | null;
  }[];

  const registrations = new Map<string, RegistrationStatus>();
  if (eventId && UUID_RE.test(eventId) && rows.length) {
    const { data: regs } = await admin
      .from("event_registrations")
      .select("profile_id, status")
      .eq("event_id", eventId)
      .in(
        "profile_id",
        rows.map((r) => r.id),
      );
    for (const r of regs ?? []) registrations.set(r.profile_id, (r.status ?? "confirmed") as RegistrationStatus);
  }

  return rows.map((r) => ({
    id: r.id,
    name: displayName(r),
    email: r.email,
    avatarUrl: r.avatar_url,
    registration: registrations.get(r.id) ?? null,
  }));
}
