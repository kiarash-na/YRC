/**
 * Event participants for the admin: one row per member who registered for
 * an event and/or checked in at it (QR or by hand). Pure helpers — the admin
 * pages load the rows with the service-role client and pass them in.
 */

/** Strava never returns an email; Strava sign-ins get this placeholder. */
export const SYNTHETIC_EMAIL_RE = /@strava\.yasrise\.run$/i;

/** The member's real email, or null for Strava placeholders / no email. */
export function realEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  return SYNTHETIC_EMAIL_RE.test(email) ? null : email;
}

export interface ParticipantProfile {
  id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
}

export type RegistrationStatus = "confirmed" | "waitlisted";

export interface RegistrationInput {
  profile_id: string;
  created_at: string;
  /** Missing on rows read before 0014 — treated as confirmed. */
  status?: RegistrationStatus | null;
  /** Admin who added the member (null = self-registered). */
  added_by?: string | null;
  /** Came from a Strava club event join (0021). */
  via_strava?: boolean | null;
  profiles: ParticipantProfile | ParticipantProfile[] | null;
}

export interface AttendanceInput {
  profile_id: string;
  checked_in_at: string;
  /** Admin who checked the member in by hand (null = QR). */
  checked_in_by?: string | null;
  profiles: ParticipantProfile | ParticipantProfile[] | null;
}

export type ParticipantStatus = "checked_in" | "registered" | "waitlisted" | "walk_in";

export interface Participant {
  profileId: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
  email: string | null;
  registeredAt: string | null;
  checkedInAt: string | null;
  /** Confirmed spot or waitlist; null when they only checked in. */
  registrationStatus: RegistrationStatus | null;
  /** 1-based place on the waitlist (null unless waitlisted). */
  waitlistPosition: number | null;
  /** Registered by an admin rather than by themselves. */
  addedByAdmin: boolean;
  /** Registered by joining the event on the Strava club (their own opt-in sync). */
  viaStrava: boolean;
  /** Checked in by an admin rather than with the QR code. */
  checkedInByAdmin: boolean;
  /**
   * checked_in = registered and showed up, registered = confirmed but not
   * (yet) checked in, waitlisted = on the waitlist and not checked in,
   * walk_in = checked in without registering first.
   */
  status: ParticipantStatus;
}

/** Supabase returns a to-one join as an object (typed loosely as an array). */
function one<T>(value: T | T[] | null): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

/** displayName() of a member without a first or last name. */
export const UNNAMED_MEMBER = "Unnamed member";

export function displayName(profile: Pick<ParticipantProfile, "first_name" | "last_name"> | null): string {
  return [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim() || UNNAMED_MEMBER;
}

export function initialsOf(profile: Pick<ParticipantProfile, "first_name" | "last_name"> | null): string {
  return (
    [profile?.first_name, profile?.last_name]
      .filter((s): s is string => Boolean(s))
      .map((s) => s[0])
      .join("")
      .toUpperCase() || "YRC"
  );
}

/**
 * Merge registrations and check-ins into one list: registered members first
 * (in the order they signed up), then walk-ins (in check-in order).
 * `emails` maps profile id → auth email (placeholders are hidden).
 */
export function buildParticipants(
  registrations: RegistrationInput[],
  attendance: AttendanceInput[],
  emails: ReadonlyMap<string, string | null> = new Map(),
): Participant[] {
  const byId = new Map<string, Participant>();
  const make = (profileId: string, profile: ParticipantProfile | null): Participant => ({
    profileId,
    name: displayName(profile),
    initials: initialsOf(profile),
    avatarUrl: profile?.avatar_url ?? null,
    email: realEmail(emails.get(profileId)),
    registeredAt: null,
    checkedInAt: null,
    registrationStatus: null,
    waitlistPosition: null,
    addedByAdmin: false,
    viaStrava: false,
    checkedInByAdmin: false,
    status: "registered",
  });

  for (const r of registrations) {
    const row = byId.get(r.profile_id) ?? make(r.profile_id, one(r.profiles));
    row.registeredAt = r.created_at;
    row.registrationStatus = r.status ?? "confirmed";
    row.addedByAdmin = Boolean(r.added_by);
    row.viaStrava = Boolean(r.via_strava);
    byId.set(r.profile_id, row);
  }
  for (const a of attendance) {
    const row = byId.get(a.profile_id) ?? make(a.profile_id, one(a.profiles));
    row.checkedInAt = a.checked_in_at;
    row.checkedInByAdmin = Boolean(a.checked_in_by);
    byId.set(a.profile_id, row);
  }

  const rows = [...byId.values()];
  for (const row of rows) {
    row.status = row.checkedInAt
      ? row.registeredAt
        ? "checked_in"
        : "walk_in"
      : row.registrationStatus === "waitlisted"
        ? "waitlisted"
        : "registered";
  }
  // Confirmed first (sign-up order), then the waitlist (its order), then walk-ins.
  const rank = (p: Participant) =>
    p.registrationStatus === "confirmed" ? 0 : p.registrationStatus === "waitlisted" ? 1 : 2;
  const time = (p: Participant) => p.registeredAt ?? p.checkedInAt ?? "";
  rows.sort((a, b) => rank(a) - rank(b) || time(a).localeCompare(time(b)));

  let position = 0;
  for (const row of rows) {
    if (row.registrationStatus === "waitlisted") row.waitlistPosition = ++position;
  }
  return rows;
}

export interface ParticipantCounts {
  /** Members with a confirmed spot (whether or not they showed up). */
  registered: number;
  /** Members on the waitlist. */
  waitlisted: number;
  /** Everyone who checked in (registered or walk-in). */
  checkedIn: number;
  /** Checked in without registering. */
  walkIns: number;
  /** Confirmed but never checked in — only meaningful once the event is past. */
  noShows: number;
}

export function countParticipants(rows: readonly Participant[]): ParticipantCounts {
  let registered = 0;
  let waitlisted = 0;
  let checkedIn = 0;
  let walkIns = 0;
  let noShows = 0;
  for (const row of rows) {
    if (row.registrationStatus === "confirmed") registered += 1;
    if (row.registrationStatus === "waitlisted") waitlisted += 1;
    if (row.checkedInAt) checkedIn += 1;
    if (row.status === "walk_in") walkIns += 1;
    if (row.status === "registered") noShows += 1;
  }
  return { registered, waitlisted, checkedIn, walkIns, noShows };
}

const berlinDateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
});

/** "2026-12-03T17:42:00Z" → "3 Dec, 18:42" (Berlin wall-clock). */
export function formatBerlinDateTime(iso: string): string {
  return berlinDateTime.format(new Date(iso));
}

// ---------------------------------------------------------------------------
// Event day (Europe/Berlin) — mirrors the database rules in 0014
// ---------------------------------------------------------------------------

const berlinDay = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Europe/Berlin",
});

/** The Berlin calendar date of `now` as "YYYY-MM-DD". */
export function berlinToday(now: Date = new Date()): string {
  return berlinDay.format(now);
}

/** "2026-12-30" + 3 → "2027-01-02" (calendar days, no time zone involved). */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export interface EventDates {
  event_date: string;
  end_date?: string | null;
  is_past?: boolean | null;
}

/**
 * Over = flagged past by the lifecycle job, or the Berlin day after its last
 * day has begun (event_is_over() in the database). Registration and the
 * waitlist are closed then.
 */
export function isEventOver(event: EventDates, today: string = berlinToday()): boolean {
  return Boolean(event.is_past) || today > (event.end_date || event.event_date);
}

/**
 * Admins can check members in by hand from 00:00 (Berlin) on the first day
 * on — also after the event, to fix a forgotten check-in (admin_check_in).
 */
export function canCheckInOn(event: Pick<EventDates, "event_date">, today: string = berlinToday()): boolean {
  return today >= event.event_date;
}

// ---------------------------------------------------------------------------
// Filtering the admin list
// ---------------------------------------------------------------------------

export type ParticipantFilter =
  | "all"
  | "confirmed"
  | "waitlisted"
  | "checked_in"
  | "not_checked_in"
  | "walk_in";

export const PARTICIPANT_FILTERS: readonly ParticipantFilter[] = [
  "all",
  "confirmed",
  "waitlisted",
  "checked_in",
  "not_checked_in",
  "walk_in",
];

/** Chip label; "Not checked in" reads "No-shows" once the event is over. */
export function filterLabel(filter: ParticipantFilter, isOver: boolean): string {
  switch (filter) {
    case "all":
      return "All";
    case "confirmed":
      return "Confirmed";
    case "waitlisted":
      return "Waitlist";
    case "checked_in":
      return "Checked in";
    case "not_checked_in":
      return isOver ? "No-shows" : "Not checked in";
    case "walk_in":
      return "Walk-ins";
  }
}

export function matchesFilter(p: Participant, filter: ParticipantFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "confirmed":
      return p.registrationStatus === "confirmed";
    case "waitlisted":
      return p.registrationStatus === "waitlisted";
    case "checked_in":
      return Boolean(p.checkedInAt);
    case "not_checked_in":
      // A confirmed spot nobody used yet (the no-shows once the event is over).
      return p.status === "registered";
    case "walk_in":
      return p.status === "walk_in";
  }
}

/** How many rows each filter chip would show. */
export function filterCounts(rows: readonly Participant[]): Record<ParticipantFilter, number> {
  const counts = Object.fromEntries(PARTICIPANT_FILTERS.map((f) => [f, 0])) as Record<ParticipantFilter, number>;
  for (const row of rows) {
    for (const filter of PARTICIPANT_FILTERS) if (matchesFilter(row, filter)) counts[filter] += 1;
  }
  return counts;
}

/** Lower case without accents, so "jose" finds "José". */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** Rows in `filter` whose name or (real) email contains every word of `query`. */
export function filterParticipants(
  rows: readonly Participant[],
  filter: ParticipantFilter,
  query = "",
): Participant[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  return rows.filter((p) => {
    if (!matchesFilter(p, filter)) return false;
    if (words.length === 0) return true;
    const haystack = foldText(`${p.name} ${p.email ?? ""}`);
    return words.every((w) => haystack.includes(w));
  });
}

// ---------------------------------------------------------------------------
// Row actions
// ---------------------------------------------------------------------------

export interface ParticipantActions {
  checkIn: boolean;
  undoCheckIn: boolean;
  /** Waitlist → confirmed spot (upcoming events only). */
  confirm: boolean;
  /** Confirmed → back of the waitlist (upcoming events with a capacity only). */
  waitlist: boolean;
  remove: boolean;
}

/**
 * What an admin can do with one row. `canCheckIn`: the Berlin event day has
 * begun; `isOver`: the event is over (no more waitlist moves); `hasCapacity`:
 * the event has a capacity (without one there is no waitlist to move to).
 */
export function participantActions(
  p: Participant,
  { canCheckIn, isOver, hasCapacity = true }: { canCheckIn: boolean; isOver: boolean; hasCapacity?: boolean },
): ParticipantActions {
  return {
    checkIn: canCheckIn && !p.checkedInAt,
    undoCheckIn: Boolean(p.checkedInAt),
    confirm: !isOver && p.registrationStatus === "waitlisted",
    waitlist: !isOver && hasCapacity && p.registrationStatus === "confirmed",
    remove: p.registrationStatus !== null,
  };
}

// ---------------------------------------------------------------------------
// Counts per event (event_participant_counts view)
// ---------------------------------------------------------------------------

export interface EventCounts {
  capacity: number | null;
  /** Confirmed spots. */
  registered: number;
  waitlisted: number;
  checked_in: number;
}

export const NO_COUNTS: EventCounts = { capacity: null, registered: 0, waitlisted: 0, checked_in: 0 };

/** "12 / 20 confirmed · 3 waitlist · 5 checked in" (a zero waitlist / check-in count is left out). */
export function describeEventCounts(counts: EventCounts): string {
  const parts = [
    counts.capacity ? `${counts.registered} / ${counts.capacity} confirmed` : `${counts.registered} confirmed`,
  ];
  if (counts.waitlisted > 0) parts.push(`${counts.waitlisted} waitlist`);
  if (counts.checked_in > 0) parts.push(`${counts.checked_in} checked in`);
  return parts.join(" · ");
}

/** Share of the capacity taken, 0–1 (null when unlimited). */
export function fillRatio(counts: Pick<EventCounts, "capacity" | "registered">): number | null {
  if (!counts.capacity) return null;
  return Math.min(1, Math.max(0, counts.registered / counts.capacity));
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

const berlinStamp = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Berlin",
});

/** "2026-12-03T17:42:00Z" → "2026-12-03 18:42" (Berlin; sorts as text). */
export function formatBerlinStamp(iso: string): string {
  const parts = Object.fromEntries(berlinStamp.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export const PARTICIPANT_CSV_HEADER = [
  "Name",
  "Email",
  "Status",
  "Waitlist position",
  "Registered at (Berlin)",
  "Checked in at (Berlin)",
  "Added by admin",
  "Manual check-in",
  "Via Strava",
] as const;

/**
 * One CSV row per participant. Email is the real address only (Strava
 * placeholders are already hidden by buildParticipants). Status is the
 * registration (Confirmed / Waitlist) or Walk-in for check-ins without one.
 */
export function participantCsvRows(rows: readonly Participant[]): (string | number | null)[][] {
  return rows.map((p) => [
    p.name,
    p.email,
    p.registrationStatus === "confirmed" ? "Confirmed" : p.registrationStatus === "waitlisted" ? "Waitlist" : "Walk-in",
    p.waitlistPosition,
    p.registeredAt ? formatBerlinStamp(p.registeredAt) : null,
    p.checkedInAt ? formatBerlinStamp(p.checkedInAt) : null,
    p.registeredAt ? (p.addedByAdmin ? "yes" : "no") : null,
    p.checkedInAt ? (p.checkedInByAdmin ? "yes" : "no") : null,
    p.registeredAt ? (p.viaStrava ? "yes" : "no") : null,
  ]);
}
