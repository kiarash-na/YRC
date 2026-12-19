/*
 * Strava club event joins → site registrations: the pure parts (no I/O).
 *
 * A site event links a Strava club event through its "Join with Strava"
 * button (events.registration_url = https://www.strava.com/clubs/<club>/
 * group_events/<id>[/occurrences/<token>]). For a member who turned the sync
 * on, the server asks Strava with THAT member's token for each linked event
 * (GET /group_events/<id>), reads their own `joined` flag and the next
 * occurrence, and applies it to the one site event it is about
 * (strava_apply_join, migration 0021). See src/lib/strava-sync.ts.
 *
 * Strava's group-event ids are larger than 2^53: they stay strings (taken
 * from the link, never from parsed JSON numbers).
 */

const GROUP_EVENT_RE = /^https?:\/\/(?:www\.)?strava\.com\/clubs\/[^/?#\s]+\/group_events\/(\d{1,25})(?=[/?#]|$)/i;

/** The Strava club event id in a "Join with Strava" link, or null. */
export function stravaGroupEventId(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const match = GROUP_EVENT_RE.exec(url.trim());
  return match ? match[1] : null;
}

/** A Strava link that is not a club event (the club page, a profile…). */
export function isStravaLinkWithoutEvent(url: string | null | undefined): boolean {
  if (typeof url !== "string" || stravaGroupEventId(url)) return false;
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    return host === "strava.com" || host.endsWith(".strava.com") || host === "strava.app.link";
  } catch {
    return false;
  }
}

/** What the sync needs from GET /group_events/<id> (for the calling athlete). */
export interface StravaGroupEvent {
  /** Did the athlete whose token asked join it (the next occurrence, for a repeating event)? */
  joined: boolean;
  /** Next start(s), ISO UTC. Strava lists the next one for a repeating event. */
  occurrences: string[];
  /** "no_repeat", "weekly", … (null when Strava leaves it out). */
  frequency: string | null;
  zone: string;
}

/** Tolerant read of Strava's group event JSON; null when it isn't one. */
export function parseGroupEvent(json: unknown): StravaGroupEvent | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const raw = json as Record<string, unknown>;
  if (typeof raw.joined !== "boolean") return null;
  const occurrences = Array.isArray(raw.upcoming_occurrences)
    ? raw.upcoming_occurrences.filter((o): o is string => typeof o === "string" && !Number.isNaN(Date.parse(o)))
    : [];
  return {
    joined: raw.joined,
    occurrences,
    frequency: typeof raw.frequency === "string" ? raw.frequency : null,
    zone: typeof raw.zone === "string" && raw.zone ? raw.zone : "Europe/Berlin",
  };
}

/** "YYYY-MM-DD" of an instant on a zone's calendar (Berlin if the zone is unknown). */
export function occurrenceDate(iso: string, zone = "Europe/Berlin"): string | null {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return null;
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      new Date(time),
    );
  try {
    return format(zone);
  } catch {
    return format("Europe/Berlin");
  }
}

/** An upcoming site event whose "Join with Strava" link is a club event. */
export interface LinkedSiteEvent {
  id: string;
  /** "YYYY-MM-DD" (Berlin). */
  eventDate: string;
}

/**
 * Which site event Strava's answer is about, or null.
 *
 * - One site event links a one-off Strava event: that one (the link is the
 *   admin's explicit choice, even if a date moved on one side).
 * - Otherwise (a weekly series shares one repeating Strava event, or several
 *   rows link one event): the site event on the date of Strava's next
 *   occurrence. Strava only reports the next week of a repeating event, so
 *   later weeks sync once they are next.
 */
export function siteEventFor(event: StravaGroupEvent, linked: LinkedSiteEvent[]): string | null {
  if (linked.length === 0) return null;
  const repeating = event.frequency !== null && event.frequency !== "no_repeat";
  if (linked.length === 1 && !repeating) return linked[0].id;
  const next = event.occurrences[0];
  const date = next ? occurrenceDate(next, event.zone) : null;
  if (!date) return null;
  const matches = linked.filter((e) => e.eventDate === date);
  return matches.length === 1 ? matches[0].id : null;
}

/** Strava's read rate limits after a call: used / allowed, 15-minute and daily. */
export interface RateUsage {
  used15: number;
  usedDay: number;
  limit15: number;
  limitDay: number;
}

function pair(value: string | null): [number, number] | null {
  if (!value) return null;
  const [a, b] = value.split(",").map((part) => Number.parseInt(part.trim(), 10));
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
}

/** Reads X-ReadRateLimit-* (falls back to X-RateLimit-*); null when absent. */
export function parseRateUsage(headers: Headers): RateUsage | null {
  const usage = pair(headers.get("x-readratelimit-usage")) ?? pair(headers.get("x-ratelimit-usage"));
  const limit = pair(headers.get("x-readratelimit-limit")) ?? pair(headers.get("x-ratelimit-limit"));
  if (!usage || !limit || limit[0] <= 0 || limit[1] <= 0) return null;
  return { used15: usage[0], usedDay: usage[1], limit15: limit[0], limitDay: limit[1] };
}

/**
 * Room for `calls` more requests while staying under `share` of both
 * windows. The sync leaves the rest for logins and the admin's "Check now".
 */
export function hasRoom(rate: RateUsage | null, calls: number, share = 0.6): boolean {
  if (!rate) return true;
  return rate.used15 + calls <= rate.limit15 * share && rate.usedDay + calls <= rate.limitDay * share;
}

/** "15-min,daily" as stored in strava_join_sync_state.read_usage. */
export function formatRateUsage(rate: RateUsage): string {
  return `${rate.used15}/${rate.limit15},${rate.usedDay}/${rate.limitDay}`;
}

/** strava_apply_join's statuses that changed a registration. */
export const JOIN_CHANGES = new Set(["registered", "waitlisted", "cancelled"]);

export type JoinStatus =
  | "registered"
  | "waitlisted"
  | "cancelled"
  | "already_registered"
  | "left"
  | "unchanged"
  | "closed"
  | "not_enabled";

export interface JoinChange {
  eventId: string;
  status: JoinStatus;
  promoted: number;
}

/** strava_apply_join's json result; null when it isn't one. */
export function parseApplyJoin(eventId: string, data: unknown): JoinChange | null {
  if (!data || typeof data !== "object") return null;
  const raw = data as Record<string, unknown>;
  const status = raw.status;
  const known: JoinStatus[] = [
    "registered",
    "waitlisted",
    "cancelled",
    "already_registered",
    "left",
    "unchanged",
    "closed",
    "not_enabled",
  ];
  if (typeof status !== "string" || !known.includes(status as JoinStatus)) return null;
  const promoted = typeof raw.promoted === "number" && raw.promoted > 0 ? raw.promoted : 0;
  return { eventId, status: status as JoinStatus, promoted };
}

/** The member-facing line after a check changed one of the page's events. */
export function joinNotice(status: JoinStatus): string | null {
  switch (status) {
    case "registered":
      return "You joined this on Strava, so you're registered here too.";
    case "waitlisted":
      return "You joined this on Strava. It's full here, so you're on the waitlist.";
    case "cancelled":
      return "You left this on Strava, so your spot here is cancelled too.";
    default:
      return null;
  }
}

/** What one sweep did (src/lib/strava-sync.ts), counts only. */
export interface SweepSummary {
  skipped?: "running" | "nothing_linked" | "nobody";
  /** Members checked this run. */
  checked: number;
  /** Members left for the next run (rate budget or call cap). */
  deferred: number;
  changes: number;
  calls: number;
  errors: number;
}

/** The admin's toast after "Check now". */
export function describeSweep(summary: SweepSummary): string {
  if (summary.skipped === "running") return "A check is already running. Try again in a minute.";
  if (summary.skipped === "nothing_linked") return "No upcoming event links a Strava club event.";
  if (summary.skipped === "nobody") return "Nobody has Strava sync on yet.";
  const members = `${summary.checked} ${summary.checked === 1 ? "member" : "members"}`;
  const changes =
    summary.changes === 0 ? "no changes" : `${summary.changes} ${summary.changes === 1 ? "change" : "changes"}`;
  const rest = summary.deferred > 0 ? ` ${summary.deferred} more next run (Strava's rate limit).` : "";
  const errors = summary.errors > 0 ? ` ${summary.errors} couldn't be checked.` : "";
  return `Checked ${members}: ${changes}.${rest}${errors}`;
}

