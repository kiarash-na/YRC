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

export function displayName(profile: Pick<ParticipantProfile, "first_name" | "last_name"> | null): string {
  return [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim() || "Unnamed member";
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
    checkedInByAdmin: false,
    status: "registered",
  });

  for (const r of registrations) {
    const row = byId.get(r.profile_id) ?? make(r.profile_id, one(r.profiles));
    row.registeredAt = r.created_at;
    row.registrationStatus = r.status ?? "confirmed";
    row.addedByAdmin = Boolean(r.added_by);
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
