import "server-only";

import { SERVER, type Admin } from "@/db/access";
import { applyStravaJoin } from "@/db/registrations";
import * as db from "@/db/strava";
import { isOn } from "@/db/switches";
import { notifyPromotions } from "@/lib/event-emails";
import { STRAVA_API_URL } from "@/lib/strava-api";
import {
  formatRateUsage,
  hasRoom,
  JOIN_CHANGES,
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
import { renewKeys } from "@/lib/strava-login";

/*
 * Strava club event joins → site registrations: the server side.
 *
 * Only members who turned it on (strava_join_sync) are checked, each with
 * their OWN Strava token, and only their own `joined` flag is read: Strava's
 * API policy lets an app show a user's Strava data only to that user unless
 * they consent, and the consent is that switch. Nobody else's Strava data is
 * requested. Every change goes through applyStravaJoin (src/db/registrations.ts).
 *
 * While the switch `strava` is off nothing is asked and nothing is written:
 * a check that found no keys would delete the member's consent.
 *
 * Runs from:
 *   - the Worker's clock, twice a day (worker/jobs.ts, runStravaJoinSweep),
 *   - a member's own page visit and turning the switch on (checkOneMember),
 *   - the admin's "Check now" (runStravaJoinSweep with force).
 */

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

/** The member's access token, renewed (and stored at once) when it expires within 2 minutes. */
async function accessToken(profileId: string): Promise<TokenResult> {
  const keys = await db.stravaKeys(SERVER, profileId);
  if (!keys) return { ok: false, reason: "no_token" };
  if (Date.parse(keys.expires_at) > Date.now() + 2 * 60_000) return { ok: true, token: keys.access_token };

  const renewed = await renewKeys(keys.refresh_token);
  if (typeof renewed === "string") return { ok: false, reason: renewed };
  // Strava may hand out a new refresh token: the old one stops working, so store both.
  try {
    await db.renewStravaKeys(SERVER, profileId, keys.refresh_token, renewed);
  } catch (error) {
    console.error("strava sync: storing a renewed key failed:", (error as Error).message);
  }
  return { ok: true, token: renewed.access_token };
}

type EventResult =
  | { ok: true; event: StravaGroupEvent; rate: RateUsage | null }
  | { ok: false; reason: "unauthorized" | "not_found" | "rate_limited" | "failed"; rate: RateUsage | null };

/** GET /group_events/<id> with the member's token: their own `joined` + the next occurrence. */
async function fetchGroupEvent(token: string, stravaId: string): Promise<EventResult> {
  let res: Response;
  try {
    res = await fetch(`${STRAVA_API_URL}/group_events/${stravaId}`, {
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
export async function linkedSiteEvents(): Promise<Map<string, LinkedSiteEvent[]>> {
  const byStravaId = new Map<string, LinkedSiteEvent[]>();
  for (const row of await db.stravaLinkedEvents(SERVER)) {
    const stravaId = stravaGroupEventId(row.registration_url);
    if (!stravaId) continue;
    const list = byStravaId.get(stravaId) ?? [];
    list.push({ id: row.id, eventDate: row.event_date });
    byStravaId.set(stravaId, list);
  }
  return byStravaId;
}

export interface MemberCheck {
  status: "ok" | "off" | "no_token" | "revoked" | "failed" | "rate_limited";
  calls: number;
  changes: JoinChange[];
  rate: RateUsage | null;
}

/**
 * Check one opted-in member against every linked Strava event and apply what
 * changed. Records checked_at and any error on their strava_join_sync row.
 */
async function checkMember(profileId: string, linked: Map<string, LinkedSiteEvent[]>): Promise<MemberCheck> {
  const result: MemberCheck = { status: "ok", calls: 0, changes: [], rate: null };
  const token = await accessToken(profileId);
  if (!token.ok) {
    // Strava isn't connected any more: nothing to check, ever.
    if (token.reason === "no_token") await db.forgetJoins(SERVER, profileId);
    else await db.noteChecked(SERVER, profileId, ERRORS[token.reason]);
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
    try {
      const answered = await applyStravaJoin(SERVER, profileId, eventId, answer.event.joined);
      if (!JOIN_CHANGES.has(answered.status)) continue;
      result.changes.push({
        eventId,
        status: answered.status,
        promoted: "promoted" in answered ? answered.promoted : 0,
      });
    } catch (error) {
      console.error("applyStravaJoin failed:", error);
      result.status = "failed";
    }
  }

  const error =
    result.status === "revoked" ? ERRORS.revoked : result.status === "failed" ? ERRORS.failed : null;
  // A rate-limited check isn't recorded as checked, so the next run retries it first.
  if (result.status !== "rate_limited") await db.noteChecked(SERVER, profileId, error);
  return result;
}

/** Email anyone a change moved off a waitlist. (Pages ask for their counts when they open.) */
async function afterChanges(changes: JoinChange[]): Promise<void> {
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
  const nothing = { calls: 0, changes: [], rate: null };
  if (!(await isOn("strava"))) return { status: "off", ...nothing };
  const linked = await linkedSiteEvents();
  if (linked.size === 0) {
    await db.noteChecked(SERVER, profileId, null);
    return { status: "ok", ...nothing };
  }
  const result = await checkMember(profileId, linked);
  if (result.rate) await db.noteReadUsage(SERVER, formatRateUsage(result.rate));
  await afterChanges(result.changes);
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
  const summary: SweepSummary = { checked: 0, deferred: 0, changes: 0, calls: 0, errors: 0 };
  if (!(await isOn("strava"))) return { ...summary, skipped: "off" };
  const now = Date.now();

  // One run at a time (the clock, a "Check now" and a slow previous run can overlap).
  if (!(await db.lockJoinSweep(SERVER, LOCK_MS))) return { ...summary, skipped: "running" };

  let rate: RateUsage | null = null;
  let lastError: string | null = null;
  const changes: JoinChange[] = [];
  try {
    const linked = await linkedSiteEvents();
    if (linked.size === 0) return { ...summary, skipped: "nothing_linked" };

    const members = await db.joinSyncMembers(SERVER);
    if (members.length === 0) return { ...summary, skipped: "nobody" };
    const due = members.filter((m) => force || !m.checked_at || Date.parse(m.checked_at) < now - RECHECK_MS);
    if (due.length === 0) return summary;

    for (const [index, member] of due.entries()) {
      if (summary.calls + linked.size > maxCalls || !hasRoom(rate, linked.size)) {
        summary.deferred = due.length - index;
        break;
      }
      const result = await checkMember(member.profile_id, linked);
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
    await db.finishJoinSweep(SERVER, {
      checked: summary.checked,
      changes: changes.length,
      error: lastError,
      readUsage: rate ? formatRateUsage(rate) : null,
    });
    await afterChanges(changes);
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
export async function stravaSyncStatus(as: Admin): Promise<StravaSyncStatus> {
  const state = await db.joinSweepState(as);
  return {
    members: state.members,
    lastRunAt: state.last_run_at,
    lastChecked: state.last_checked,
    lastChanges: state.last_changes,
    lastError: state.last_error,
    readUsage: state.read_usage,
  };
}
