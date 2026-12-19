import "server-only";

import { revalidatePath } from "next/cache";

import { notifyPromotions } from "@/lib/event-emails";
import {
  formatRateUsage,
  hasRoom,
  JOIN_CHANGES,
  parseApplyJoin,
  parseGroupEvent,
  parseRateUsage,
  siteEventFor,
  stravaGroupEventId,
  type JoinChange,
  type LinkedSiteEvent,
  type RateUsage,
  type StravaGroupEvent,
  type SweepSummary,
} from "@/lib/strava-joins";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * Strava club event joins → site registrations: the server side.
 *
 * Only members who turned it on (strava_join_sync) are checked, each with
 * their OWN Strava token, and only their own `joined` flag is read: Strava's
 * API policy lets an app show a user's Strava data only to that user unless
 * they consent, and the consent is that switch. Nobody else's Strava data is
 * requested. Every change goes through strava_apply_join (migration 0021).
 *
 * Runs from:
 *   - /api/cron/strava-joins, which the database's pg_cron job calls twice
 *     a day, 06:05 and 18:05 Munich time in winter (runStravaJoinSweep),
 *   - a member's own page visit and turning the switch on (checkOneMember),
 *   - the admin's "Check now" (runStravaJoinSweep with force).
 */

type Admin = ReturnType<typeof createAdminClient>;

const STRAVA_API = "https://www.strava.com/api/v3";
const TIMEOUT_MS = 8000;
/** A member is checked again by the sweep after this long. */
const RECHECK_MS = 10 * 60_000;
/** The sweep's lock: a crashed run frees it after this long. */
const LOCK_MS = 4 * 60_000;
/** Calls per run: under 60% of Strava's 200 per 15 min (hasRoom checks too). */
const DEFAULT_MAX_CALLS = 100;

const ERRORS = {
  revoked: "Strava access ended. Log in with Strava again, then turn this back on.",
  failed: "Couldn't reach Strava. It will try again shortly.",
} as const;

// ---------------------------------------------------------------------------
// Strava calls
// ---------------------------------------------------------------------------

type TokenResult = { ok: true; token: string } | { ok: false; reason: "no_token" | "revoked" | "failed" };

/** The member's access token, refreshed (and stored back) when it expires within 2 minutes. */
async function accessToken(admin: Admin, profileId: string): Promise<TokenResult> {
  const { data, error } = await admin
    .from("strava_tokens")
    .select("access_token, refresh_token, expires_at")
    .eq("profile_id", profileId)
    .maybeSingle();
  if (error) return { ok: false, reason: "failed" };
  if (!data) return { ok: false, reason: "no_token" };
  if (Date.parse(data.expires_at) > Date.now() + 2 * 60_000) return { ok: true, token: data.access_token };

  let res: Response;
  try {
    res = await fetch(`${STRAVA_API}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.STRAVA_CLIENT_ID,
        client_secret: process.env.STRAVA_CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: data.refresh_token,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: "failed" };
  }
  // A refused refresh token means the member revoked our access on Strava.
  if (res.status === 400 || res.status === 401) return { ok: false, reason: "revoked" };
  if (!res.ok) return { ok: false, reason: "failed" };
  const body = (await res.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
  } | null;
  if (!body?.access_token || !body.refresh_token || typeof body.expires_at !== "number") {
    return { ok: false, reason: "failed" };
  }
  // Strava may rotate the refresh token: the old one stops working, so store both.
  const { error: saveError } = await admin
    .from("strava_tokens")
    .update({
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      expires_at: new Date(body.expires_at * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("profile_id", profileId);
  if (saveError) console.error("strava sync: storing a refreshed token failed:", saveError.message);
  return { ok: true, token: body.access_token };
}

type EventResult =
  | { ok: true; event: StravaGroupEvent; rate: RateUsage | null }
  | { ok: false; reason: "unauthorized" | "not_found" | "rate_limited" | "failed"; rate: RateUsage | null };

/** GET /group_events/<id> with the member's token: their own `joined` + the next occurrence. */
async function fetchGroupEvent(token: string, stravaId: string): Promise<EventResult> {
  let res: Response;
  try {
    res = await fetch(`${STRAVA_API}/group_events/${stravaId}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: "failed", rate: null };
  }
  const rate = parseRateUsage(res.headers);
  if (res.status === 401) return { ok: false, reason: "unauthorized", rate };
  if (res.status === 403 || res.status === 404) return { ok: false, reason: "not_found", rate };
  if (res.status === 429) return { ok: false, reason: "rate_limited", rate };
  if (!res.ok) return { ok: false, reason: "failed", rate };
  const event = parseGroupEvent(await res.json().catch(() => null));
  return event ? { ok: true, event, rate } : { ok: false, reason: "failed", rate };
}

// ---------------------------------------------------------------------------
// The work
// ---------------------------------------------------------------------------

/** Upcoming site events that link a Strava club event, by Strava event id. */
export async function linkedSiteEvents(admin: Admin): Promise<Map<string, LinkedSiteEvent[]>> {
  const { data, error } = await admin
    .from("events")
    .select("id, event_date, registration_url")
    .eq("is_past", false)
    .ilike("registration_url", "%strava.com/clubs/%/group_events/%")
    .order("event_date")
    .limit(200);
  if (error) throw new Error(`loading linked events failed: ${error.message}`);
  const byStravaId = new Map<string, LinkedSiteEvent[]>();
  for (const row of data ?? []) {
    const stravaId = stravaGroupEventId(row.registration_url);
    if (!stravaId) continue;
    const list = byStravaId.get(stravaId) ?? [];
    list.push({ id: row.id, eventDate: row.event_date });
    byStravaId.set(stravaId, list);
  }
  return byStravaId;
}

export interface MemberCheck {
  status: "ok" | "no_token" | "revoked" | "failed" | "rate_limited";
  calls: number;
  changes: JoinChange[];
  rate: RateUsage | null;
}

/**
 * Check one opted-in member against every linked Strava event and apply what
 * changed. Records checked_at and any error on their strava_join_sync row.
 */
async function checkMember(
  admin: Admin,
  profileId: string,
  linked: Map<string, LinkedSiteEvent[]>,
): Promise<MemberCheck> {
  const result: MemberCheck = { status: "ok", calls: 0, changes: [], rate: null };
  const token = await accessToken(admin, profileId);
  if (!token.ok) {
    if (token.reason === "no_token") {
      // Strava isn't connected any more: nothing to check, ever.
      await admin.from("strava_event_joins").delete().eq("profile_id", profileId);
      await admin.from("strava_join_sync").delete().eq("profile_id", profileId);
    } else {
      await admin
        .from("strava_join_sync")
        .update({ checked_at: new Date().toISOString(), error: ERRORS[token.reason] })
        .eq("profile_id", profileId);
    }
    return { ...result, status: token.reason };
  }

  for (const [stravaId, siteEvents] of linked) {
    const answer = await fetchGroupEvent(token.token, stravaId);
    result.calls += 1;
    if (answer.rate) result.rate = answer.rate;
    if (!answer.ok) {
      if (answer.reason === "not_found") continue; // private, deleted or not in the member's reach
      result.status = answer.reason === "unauthorized" ? "revoked" : answer.reason;
      break;
    }
    const eventId = siteEventFor(answer.event, siteEvents);
    if (!eventId) continue;
    const { data, error } = await admin.rpc("strava_apply_join", {
      p_profile_id: profileId,
      p_event_id: eventId,
      p_joined: answer.event.joined,
    });
    if (error) {
      console.error("strava_apply_join failed:", error.code, error.message);
      result.status = "failed";
      continue;
    }
    const change = parseApplyJoin(eventId, data);
    if (change && JOIN_CHANGES.has(change.status)) result.changes.push(change);
  }

  const error =
    result.status === "revoked" ? ERRORS.revoked : result.status === "failed" ? ERRORS.failed : null;
  // A rate-limited check isn't recorded as checked, so the next run retries it first.
  if (result.status !== "rate_limited") {
    await admin
      .from("strava_join_sync")
      .update({ checked_at: new Date().toISOString(), error })
      .eq("profile_id", profileId);
  }
  return result;
}

/** Refresh the pages a change shows on, and email anyone it moved off a waitlist. */
async function afterChanges(admin: Admin, changes: JoinChange[]): Promise<void> {
  if (changes.length === 0) return;
  const eventIds = [...new Set(changes.map((c) => c.eventId))];
  const { data } = await admin.from("events").select("id, slug, series_slug").in("id", eventIds);
  const series = [...new Set((data ?? []).map((e) => e.series_slug).filter(Boolean))] as string[];
  const slugs = new Set((data ?? []).map((e) => e.slug));
  if (series.length > 0) {
    const { data: weeks } = await admin
      .from("events")
      .select("slug")
      .in("series_slug", series)
      .eq("is_past", false);
    for (const week of weeks ?? []) slugs.add(week.slug);
  }
  try {
    for (const slug of slugs) revalidatePath(`/events/${slug}`);
    for (const id of eventIds) revalidatePath(`/admin/events/${id}`);
    revalidatePath("/admin/events");
    revalidatePath("/admin/members");
  } catch (error) {
    console.error("strava sync: revalidation failed:", (error as Error).message);
  }
  for (const id of new Set(changes.filter((c) => c.promoted > 0).map((c) => c.eventId))) {
    try {
      await notifyPromotions(id);
    } catch (error) {
      console.error("strava sync: notifyPromotions failed:", error);
    }
  }
}

/** Check one member now (their page visit, or turning the switch on). */
export async function checkOneMember(profileId: string): Promise<MemberCheck> {
  const admin = createAdminClient();
  const linked = await linkedSiteEvents(admin);
  if (linked.size === 0) {
    await admin
      .from("strava_join_sync")
      .update({ checked_at: new Date().toISOString(), error: null })
      .eq("profile_id", profileId);
    return { status: "ok", calls: 0, changes: [], rate: null };
  }
  const result = await checkMember(admin, profileId, linked);
  if (result.rate) {
    await admin
      .from("strava_join_sync_state")
      .update({ read_usage: formatRateUsage(result.rate), read_usage_at: new Date().toISOString() })
      .eq("id", true);
  }
  await afterChanges(admin, result.changes);
  return result;
}


/**
 * Check the opted-in members who are due (least recently checked first),
 * within a call cap and well under Strava's rate limits. `force` re-checks
 * members checked in the last 10 minutes too (the admin's "Check now").
 */
export async function runStravaJoinSweep({
  force = false,
  maxCalls = DEFAULT_MAX_CALLS,
}: { force?: boolean; maxCalls?: number } = {}): Promise<SweepSummary> {
  const admin = createAdminClient();
  const summary: SweepSummary = { checked: 0, deferred: 0, changes: 0, calls: 0, errors: 0 };
  const now = Date.now();

  // One run at a time (the cron, a "Check now" and a slow previous run can overlap).
  const { data: lock } = await admin
    .from("strava_join_sync_state")
    .update({ running_until: new Date(now + LOCK_MS).toISOString() })
    .eq("id", true)
    .or(`running_until.is.null,running_until.lt."${new Date(now).toISOString()}"`)
    .select("read_usage, read_usage_at");
  if (!lock || lock.length === 0) return { ...summary, skipped: "running" };

  let rate: RateUsage | null = null;
  let lastError: string | null = null;
  const changes: JoinChange[] = [];
  try {
    const linked = await linkedSiteEvents(admin);
    if (linked.size === 0) return { ...summary, skipped: "nothing_linked" };

    const { data: members, error } = await admin
      .from("strava_join_sync")
      .select("profile_id, checked_at")
      .order("checked_at", { ascending: true, nullsFirst: true })
      .limit(500);
    if (error) throw new Error(`loading members failed: ${error.message}`);
    const due = (members ?? []).filter(
      (m) => force || !m.checked_at || Date.parse(m.checked_at) < now - RECHECK_MS,
    );
    if ((members ?? []).length === 0) return { ...summary, skipped: "nobody" };
    if (due.length === 0) return summary;

    for (const [index, member] of due.entries()) {
      if (summary.calls + linked.size > maxCalls || !hasRoom(rate, linked.size)) {
        summary.deferred = due.length - index;
        break;
      }
      const result = await checkMember(admin, member.profile_id, linked);
      summary.calls += result.calls;
      if (result.rate) rate = result.rate;
      if (result.status === "rate_limited") {
        summary.deferred = due.length - index;
        lastError = "Strava's rate limit was reached; the rest wait for the next run.";
        break;
      }
      summary.checked += 1;
      if (result.status === "failed" || result.status === "revoked") summary.errors += 1;
      if (result.status === "failed") lastError = ERRORS.failed;
      changes.push(...result.changes);
    }
    summary.changes = changes.length;
    return summary;
  } catch (error) {
    lastError = (error as Error).message.slice(0, 300);
    summary.errors += 1;
    throw error;
  } finally {
    await admin
      .from("strava_join_sync_state")
      .update({
        running_until: null,
        last_run_at: new Date().toISOString(),
        last_checked: summary.checked,
        last_changes: changes.length,
        last_error: lastError,
        ...(rate ? { read_usage: formatRateUsage(rate), read_usage_at: new Date().toISOString() } : {}),
      })
      .eq("id", true);
    await afterChanges(admin, changes);
  }
}

export interface StravaSyncStatus {
  /** Members who turned the sync on. */
  members: number;
  lastRunAt: string | null;
  lastChecked: number;
  lastChanges: number;
  lastError: string | null;
  /** "15-min,daily" read usage, e.g. "8/200,22/2000". */
  readUsage: string | null;
}

/** For the admin event page: how the sync is doing. */
export async function stravaSyncStatus(admin: Admin): Promise<StravaSyncStatus> {
  const [{ count }, { data: state }] = await Promise.all([
    admin.from("strava_join_sync").select("profile_id", { count: "exact", head: true }),
    admin
      .from("strava_join_sync_state")
      .select("last_run_at, last_checked, last_changes, last_error, read_usage")
      .eq("id", true)
      .maybeSingle(),
  ]);
  return {
    members: count ?? 0,
    lastRunAt: state?.last_run_at ?? null,
    lastChecked: state?.last_checked ?? 0,
    lastChanges: state?.last_changes ?? 0,
    lastError: state?.last_error ?? null,
    readUsage: state?.read_usage ?? null,
  };
}
