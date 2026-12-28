/**
 * Admin member management: pure helpers (no I/O) for the members list
 * (search, filters, sort, paging, CSV) and the member detail page
 * (bookings with their status). The pages load the rows (src/db/members.ts)
 * and pass them in; searching and sorting happen here, because SQLite knows
 * neither upper-case umlauts nor an alphabet.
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

/** Search words without punctuation. At most 4; every word has to match somewhere. */
export function memberSearchWords(q: string): string[] {
  return q
    .replace(/[%,().*\\:"'[\]{}<>!|&;]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
}

/** Every word is in the first name, last name, email or city, in any case. */
export function memberMatches(
  row: Pick<MemberRow, "first_name" | "last_name" | "email" | "city">,
  words: readonly string[],
): boolean {
  const texts = [row.first_name, row.last_name, row.email, row.city].map((text) => (text ?? "").toLowerCase());
  return words.every((word) => texts.some((text) => text.includes(word.toLowerCase())));
}

export function memberPassesFilter(row: MemberRow, filter: MemberFilter, now: Date = new Date()): boolean {
  switch (filter) {
    case "email":
      return row.email !== null;
    case "strava":
      return row.strava_athlete_id !== null;
    case "no-strava":
      return row.strava_athlete_id === null;
    case "blocked":
      return isBlocked(row.banned_until, now);
    case "admins":
      return Boolean(row.is_admin);
    case "hidden":
      return Boolean(row.leaderboard_opt_out);
    default:
      return true;
  }
}

/** The alphabet of the old database (en_US): ä beside a, other scripts after Latin. */
const alphabet = new Intl.Collator("en-US");
const down = (a: string | number, b: string | number) => (a < b ? 1 : a > b ? -1 : 0);

/** Row order of a sort; the id last keeps pages stable. */
export function compareMembers(sort: MemberSort): (a: MemberRow, b: MemberRow) => number {
  const byId = (a: MemberRow, b: MemberRow) => -down(a.id, b.id);
  const newest = (a: MemberRow, b: MemberRow) => down(a.created_at, b.created_at) || byId(a, b);
  switch (sort) {
    case "name":
      return (a, b) =>
        alphabet.compare(a.first_name ?? "", b.first_name ?? "") || alphabet.compare(a.last_name ?? "", b.last_name ?? "") || byId(a, b);
    case "points":
      return (a, b) => down(a.total_points ?? 0, b.total_points ?? 0) || newest(a, b);
    case "last-check-in":
      return (a, b) => down(a.last_check_in_at ?? "", b.last_check_in_at ?? "") || newest(a, b);
    default:
      return newest;
  }
}

/** Search, filter and sort of the members list, over all members. */
export function selectMembers<T extends MemberRow>(
  rows: readonly T[],
  query: Pick<MembersQuery, "q" | "filter" | "sort">,
  now: Date = new Date(),
): T[] {
  const words = memberSearchWords(query.q);
  return rows
    .filter((row) => memberPassesFilter(row, query.filter, now) && memberMatches(row, words))
    .sort(compareMembers(query.sort));
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** One row of memberList() (src/db/members.ts). */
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
  /** Real email; null for Strava sign-ins (the invented address is left out). */
  email: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
  is_admin: boolean | null;
  total_points: number | null;
  registrations: number | null;
  check_ins: number | null;
  last_check_in_at: string | null;
}

/** Whether a sign-in ban (user.banned_until) is in force. */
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
  /** Place on the waitlist, from 1. */
  waitlist_position?: number | null;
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
 * into upcoming (soonest first) and past (latest first).
 */
export function buildMemberBookings(
  registrations: readonly BookingRegistrationInput[],
  attendance: readonly BookingAttendanceInput[],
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
    row.waitlistPosition = r.waitlist_position ?? null;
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
    if (row.status !== "waitlisted") row.waitlistPosition = null;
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
