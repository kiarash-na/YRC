/**
 * Admin member management: pure helpers (no I/O) for the members list
 * (search, filters, sort, paging, CSV) and the member detail page
 * (bookings with their status). The pages load rows with the service-role
 * client — the list through the admin_members() RPC (migration 0014) — and
 * pass them in.
 */

import type { CsvValue } from "@/lib/csv";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MEMBERS_PER_PAGE = 50;

// ---------------------------------------------------------------------------
// List query (URL search params)
// ---------------------------------------------------------------------------

export const MEMBER_FILTERS = [
  { value: "all", label: "All" },
  { value: "email", label: "Has email" },
  { value: "strava", label: "Strava linked" },
  { value: "no-strava", label: "No Strava" },
  { value: "blocked", label: "Blocked" },
  { value: "admins", label: "Admins" },
  { value: "hidden", label: "Hidden from leaderboard" },
] as const;

export type MemberFilter = (typeof MEMBER_FILTERS)[number]["value"];

export const MEMBER_SORTS = [
  { value: "newest", label: "Newest" },
  { value: "name", label: "Name" },
  { value: "points", label: "Points" },
  { value: "last-check-in", label: "Last check-in" },
] as const;

export type MemberSort = (typeof MEMBER_SORTS)[number]["value"];

export interface MembersQuery {
  /** The search box as typed (trimmed, max 60 chars). */
  q: string;
  filter: MemberFilter;
  sort: MemberSort;
  /** 1-based. */
  page: number;
}

type SearchParamsLike = URLSearchParams | Record<string, string | string[] | undefined>;

function param(params: SearchParamsLike, key: string): string {
  const raw = params instanceof URLSearchParams ? params.get(key) : params[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value : "";
}

const isFilter = (value: string): value is MemberFilter => MEMBER_FILTERS.some((f) => f.value === value);
const isSort = (value: string): value is MemberSort => MEMBER_SORTS.some((s) => s.value === value);

/** Read ?q=&filter=&sort=&page= — unknown values fall back to the defaults. */
export function parseMembersQuery(params: SearchParamsLike): MembersQuery {
  const filter = param(params, "filter");
  const sort = param(params, "sort");
  const page = Number.parseInt(param(params, "page"), 10);
  return {
    q: param(params, "q").trim().slice(0, 60),
    filter: isFilter(filter) ? filter : "all",
    sort: isSort(sort) ? sort : "newest",
    page: Number.isFinite(page) && page >= 1 ? Math.min(page, 10_000) : 1,
  };
}

/**
 * URL for the list (or its CSV export) with some of the query changed.
 * Defaults are left out, so the plain list stays "/admin/members".
 */
export function membersHref(
  query: MembersQuery,
  patch: Partial<MembersQuery> = {},
  path = "/admin/members",
): string {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.filter !== "all") params.set("filter", next.filter);
  if (next.sort !== "newest") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

/**
 * Search words with PostgREST filter syntax removed (commas, parentheses,
 * wildcards, quotes, …), so the .or() strings below can't be broken out of.
 * At most 4 words; every word has to match somewhere.
 */
export function memberSearchWords(q: string): string[] {
  return q
    .replace(/[%,().*\\:"'[\]{}<>!|&;]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
}

const SEARCH_COLUMNS = ["first_name", "last_name", "email", "city"] as const;

/** One PostgREST .or() string per word: name, email or city contains it. */
export function memberSearchOr(words: readonly string[]): string[] {
  return words.map((word) => SEARCH_COLUMNS.map((column) => `${column}.ilike.*${word}*`).join(","));
}

/** A filter on the admin_members() result, applied with the PostgREST builder. */
export type MemberCondition =
  | { op: "is_null" | "not_null"; column: string }
  | { op: "eq"; column: string; value: boolean }
  | { op: "gt"; column: string; value: string };

export function memberFilterConditions(filter: MemberFilter, now: Date = new Date()): MemberCondition[] {
  switch (filter) {
    case "email":
      return [{ op: "not_null", column: "email" }];
    case "strava":
      return [{ op: "not_null", column: "strava_athlete_id" }];
    case "no-strava":
      return [{ op: "is_null", column: "strava_athlete_id" }];
    case "blocked":
      return [{ op: "gt", column: "banned_until", value: now.toISOString() }];
    case "admins":
      return [{ op: "eq", column: "is_admin", value: true }];
    case "hidden":
      return [{ op: "eq", column: "leaderboard_opt_out", value: true }];
    default:
      return [];
  }
}

export interface MemberOrder {
  column: string;
  ascending: boolean;
  nullsFirst?: boolean;
}

/** Sort columns, most significant first; the id last keeps pages stable. */
export function memberSortOrder(sort: MemberSort): MemberOrder[] {
  const tail: MemberOrder[] = [{ column: "id", ascending: true }];
  switch (sort) {
    case "name":
      return [
        { column: "first_name", ascending: true },
        { column: "last_name", ascending: true },
        ...tail,
      ];
    case "points":
      return [
        { column: "total_points", ascending: false },
        { column: "created_at", ascending: false },
        ...tail,
      ];
    case "last-check-in":
      return [
        { column: "last_check_in_at", ascending: false, nullsFirst: false },
        { column: "created_at", ascending: false },
        ...tail,
      ];
    default:
      return [{ column: "created_at", ascending: false }, ...tail];
  }
}

/** First/last row index (inclusive) of a page, for PostgREST .range(). */
export function pageRange(page: number, perPage = MEMBERS_PER_PAGE): { from: number; to: number } {
  const from = (Math.max(1, page) - 1) * perPage;
  return { from, to: from + perPage - 1 };
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** One row of the admin_members() RPC (migration 0014). */
export interface MemberRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  city: string | null;
  country: string | null;
  created_at: string;
  leaderboard_opt_out: boolean | null;
  strava_athlete_id: number | null;
  /** Real email; null for Strava sign-ins (placeholder hidden by the RPC). */
  email: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
  is_admin: boolean | null;
  total_points: number | null;
  registrations: number | null;
  check_ins: number | null;
  last_check_in_at: string | null;
}

/** Whether a sign-in ban (auth.users.banned_until) is in force. */
export function isBlocked(bannedUntil: string | null | undefined, now: Date = new Date()): boolean {
  if (!bannedUntil) return false;
  const until = new Date(bannedUntil).getTime();
  return Number.isFinite(until) && until > now.getTime();
}

export function memberLocation(row: Pick<MemberRow, "city" | "country">): string {
  return [row.city, row.country].filter(Boolean).join(", ");
}

export const MEMBER_CSV_HEADER = [
  "Member ID",
  "First name",
  "Last name",
  "Email",
  "City",
  "Country",
  "Strava athlete ID",
  "Points",
  "Registrations",
  "Check-ins",
  "Last check-in",
  "Joined",
  "Last sign-in",
  "Admin",
  "Blocked",
  "Hidden from leaderboard",
] as const;

/** CSV cells for one member (dates as ISO timestamps, flags as yes/no). */
export function memberCsvRow(row: MemberRow, now: Date = new Date()): CsvValue[] {
  const yesNo = (value: boolean) => (value ? "yes" : "no");
  return [
    row.id,
    row.first_name ?? "",
    row.last_name ?? "",
    row.email ?? "",
    row.city ?? "",
    row.country ?? "",
    row.strava_athlete_id ?? "",
    row.total_points ?? 0,
    row.registrations ?? 0,
    row.check_ins ?? 0,
    row.last_check_in_at ?? "",
    row.created_at,
    row.last_sign_in_at ?? "",
    yesNo(Boolean(row.is_admin)),
    yesNo(isBlocked(row.banned_until, now)),
    yesNo(Boolean(row.leaderboard_opt_out)),
  ];
}

// ---------------------------------------------------------------------------
// Dates (Europe/Berlin, like the event lifecycle)
// ---------------------------------------------------------------------------

const berlinDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's calendar date in Berlin, "YYYY-MM-DD". */
export function berlinToday(now: Date = new Date()): string {
  return berlinDay.format(now);
}

const berlinDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Berlin",
});

/** A timestamp as its Berlin calendar date: "2026-12-02T23:30:00Z" → "3 Dec 2026". */
export function formatBerlinDate(iso: string): string {
  return berlinDate.format(new Date(iso));
}

const dayOnly = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** A date-only value (events.event_date): "2026-12-06" → "Sun, 6 Dec 2026". */
export function formatEventDay(date: string): string {
  return dayOnly.format(new Date(`${date}T00:00:00Z`));
}

// ---------------------------------------------------------------------------
// Bookings (member detail)
// ---------------------------------------------------------------------------

export interface BookingEvent {
  id: string;
  title: string;
  slug: string;
  event_date: string;
  end_date: string | null;
  is_past: boolean;
}

/** Same rule as event_is_over() in 0014: past flag, or its last day is behind us (Berlin). */
export function isEventOver(event: Pick<BookingEvent, "event_date" | "end_date" | "is_past">, today: string): boolean {
  return event.is_past || today > (event.end_date ?? event.event_date);
}

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T> | undefined): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

export interface BookingRegistrationInput {
  event_id: string;
  created_at: string;
  status?: "confirmed" | "waitlisted" | null;
  added_by?: string | null;
  via_strava?: boolean | null;
  events: Joined<BookingEvent>;
}

export interface BookingAttendanceInput {
  event_id: string;
  checked_in_at: string;
  checked_in_by?: string | null;
  events: Joined<BookingEvent>;
}

/**
 * confirmed / waitlisted = upcoming and not checked in yet;
 * checked_in = registered and showed up; walk_in = checked in without
 * registering; no_show = confirmed for an event that is over, never checked
 * in; missed = still on the waitlist when the event ended.
 */
export type BookingStatus = "confirmed" | "waitlisted" | "checked_in" | "walk_in" | "no_show" | "missed";

export interface Booking {
  event: BookingEvent;
  upcoming: boolean;
  status: BookingStatus;
  /** 1-based place on the waitlist (upcoming waitlisted bookings only). */
  waitlistPosition: number | null;
  registeredAt: string | null;
  checkedInAt: string | null;
  addedByAdmin: boolean;
  /** Registered by joining the event on the Strava club. */
  viaStrava: boolean;
  checkedInByAdmin: boolean;
}

/**
 * One row per event the member registered for and/or checked in at, split
 * into upcoming (soonest first) and past (latest first). `positions` maps
 * event id → the member's waitlist position (see waitlistPositions()).
 */
export function buildMemberBookings(
  registrations: readonly BookingRegistrationInput[],
  attendance: readonly BookingAttendanceInput[],
  positions: ReadonlyMap<string, number>,
  today: string,
): { upcoming: Booking[]; past: Booking[] } {
  const byEvent = new Map<string, Booking & { registration: "confirmed" | "waitlisted" | null }>();
  const make = (event: BookingEvent) => ({
    event,
    upcoming: !isEventOver(event, today),
    status: "confirmed" as BookingStatus,
    waitlistPosition: null,
    registeredAt: null,
    checkedInAt: null,
    addedByAdmin: false,
    viaStrava: false,
    checkedInByAdmin: false,
    registration: null,
  });

  for (const r of registrations) {
    const event = one(r.events);
    if (!event) continue;
    const row = byEvent.get(r.event_id) ?? make(event);
    row.registeredAt = r.created_at;
    row.registration = r.status ?? "confirmed";
    row.addedByAdmin = Boolean(r.added_by);
    row.viaStrava = Boolean(r.via_strava);
    byEvent.set(r.event_id, row);
  }
  for (const a of attendance) {
    const event = one(a.events);
    if (!event) continue;
    const row = byEvent.get(a.event_id) ?? make(event);
    row.checkedInAt = a.checked_in_at;
    row.checkedInByAdmin = Boolean(a.checked_in_by);
    byEvent.set(a.event_id, row);
  }

  const upcoming: Booking[] = [];
  const past: Booking[] = [];
  for (const { registration, ...row } of byEvent.values()) {
    if (row.checkedInAt) row.status = registration ? "checked_in" : "walk_in";
    else if (registration === "waitlisted") row.status = row.upcoming ? "waitlisted" : "missed";
    else row.status = row.upcoming ? "confirmed" : "no_show";
    if (row.status === "waitlisted") row.waitlistPosition = positions.get(row.event.id) ?? null;
    (row.upcoming ? upcoming : past).push(row);
  }
  upcoming.sort((a, b) => a.event.event_date.localeCompare(b.event.event_date));
  past.sort((a, b) => b.event.event_date.localeCompare(a.event.event_date));
  return { upcoming, past };
}

export function bookingStatusLabel(booking: Pick<Booking, "status" | "waitlistPosition">): string {
  switch (booking.status) {
    case "confirmed":
      return "Confirmed";
    case "waitlisted":
      return booking.waitlistPosition ? `Waitlist #${booking.waitlistPosition}` : "Waitlist";
    case "checked_in":
      return "Checked in";
    case "walk_in":
      return "Walk-in";
    case "no_show":
      return "No-show";
    case "missed":
      return "Waitlist, no spot";
  }
}

/** Upcoming bookings an admin may remove (not once the member checked in). */
export function canRemoveBooking(booking: Pick<Booking, "upcoming" | "status">): boolean {
  return booking.upcoming && (booking.status === "confirmed" || booking.status === "waitlisted");
}

export interface WaitlistRow {
  id: string;
  event_id: string;
  profile_id: string;
  created_at: string;
}

/** A Postgres timestamp in microseconds (Date alone keeps only milliseconds). */
function micros(iso: string): number {
  const fraction = iso.match(/:\d{2}\.(\d+)/)?.[1] ?? "";
  return new Date(iso).getTime() * 1000 + Number(`${fraction}000000`.slice(3, 6));
}

/**
 * The member's 1-based waitlist position per event, from all waitlisted
 * rows of those events — same order as waitlist_position() in 0014
 * (created_at, then id).
 */
export function waitlistPositions(rows: readonly WaitlistRow[], profileId: string): Map<string, number> {
  const byEvent = new Map<string, WaitlistRow[]>();
  for (const row of rows) byEvent.set(row.event_id, [...(byEvent.get(row.event_id) ?? []), row]);
  const positions = new Map<string, number>();
  for (const [eventId, list] of byEvent) {
    list.sort((a, b) => micros(a.created_at) - micros(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const index = list.findIndex((row) => row.profile_id === profileId);
    if (index >= 0) positions.set(eventId, index + 1);
  }
  return positions;
}
