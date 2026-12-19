"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { isE2ERequest } from "@/lib/e2e";
import { describeSweep, type JoinChange } from "@/lib/strava-joins";
import { checkOneMember, runStravaJoinSweep } from "@/lib/strava-sync";
import { createClient } from "@/lib/supabase/server";

/*
 * The Strava join sync's actions (src/lib/strava-sync.ts):
 *   members  turn it on/off for themselves and get checked on their visits,
 *   admins   "Check now" on an event page.
 * Members act with their own session; the checks themselves use the
 * service role and touch only that member's data.
 */

/** A member's visit re-checks them at most this often. */
const VISIT_RECHECK_MS = 2 * 60_000;

export type StravaJoinSwitchResult =
  | { status: "enabled"; changes: JoinChange[] }
  | { status: "disabled" }
  | { status: "no_strava" | "not_authenticated" | "error" };

/** Turn "add me when I join on Strava" on (and check right away) or off. */
export async function setMyStravaJoinSync(enabled: boolean): Promise<StravaJoinSwitchResult> {
  if (typeof enabled !== "boolean") return { status: "error" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "not_authenticated" };

  const { data, error } = await supabase.rpc("set_strava_join_sync", { p_enabled: enabled });
  if (error) {
    console.error("set_strava_join_sync failed:", error.code, error.message);
    return { status: "error" };
  }
  const status = (data as { status?: string } | null)?.status;
  if (status === "no_strava") return { status: "no_strava" };
  if (status === "disabled") {
    revalidatePath("/profile/settings");
    return { status: "disabled" };
  }
  if (status !== "enabled") return { status: "error" };

  revalidatePath("/profile/settings");
  try {
    const result = await checkOneMember(user.id);
    return { status: "enabled", changes: result.changes };
  } catch (checkError) {
    console.error("strava sync: first check failed:", checkError);
    return { status: "enabled", changes: [] };
  }
}

export type StravaJoinCheckResult =
  | { status: "checked"; changes: JoinChange[] }
  | { status: "fresh" | "off" | "not_authenticated" | "error" };

/** On a member's event page visit: apply their Strava joins (throttled). */
export async function checkMyStravaJoins(): Promise<StravaJoinCheckResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "not_authenticated" };

  const { data, error } = await supabase.rpc("get_my_strava_join_sync");
  if (error) {
    console.error("get_my_strava_join_sync failed:", error.code, error.message);
    return { status: "error" };
  }
  const state = (data ?? {}) as { enabled?: boolean; checked_at?: string | null };
  if (!state.enabled) return { status: "off" };
  if (state.checked_at && Date.parse(state.checked_at) > Date.now() - VISIT_RECHECK_MS) {
    return { status: "fresh" };
  }
  try {
    const result = await checkOneMember(user.id);
    return result.status === "ok" || result.changes.length > 0
      ? { status: "checked", changes: result.changes }
      : { status: "error" };
  } catch (checkError) {
    console.error("strava sync: visit check failed:", checkError);
    return { status: "error" };
  }
}

/** Admin "Check now": every opted-in member, still within Strava's rate limits. */
export async function checkStravaJoinsNow(eventId: string): Promise<ActionResult> {
  await requireAdmin();
  // Token-free test mode never calls Strava or writes.
  if (await isE2ERequest()) return { ok: true, message: "Test mode: Strava isn't called." };
  try {
    const summary = await runStravaJoinSweep({ force: true, maxCalls: 80 });
    if (typeof eventId === "string") revalidatePath(`/admin/events/${eventId}`);
    return { ok: true, message: describeSweep(summary) };
  } catch (error) {
    console.error("checkStravaJoinsNow failed:", error);
    return { ok: false, error: "Couldn't check Strava. Try again in a minute." };
  }
}
