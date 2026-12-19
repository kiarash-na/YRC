import { countParticipants, displayName, realEmail, type Participant } from "@/lib/participants";

/**
 * Pure shaping for the Agent's member and participant tools (tools.ts loads
 * the rows): what the model sees for find_members and list_event_people.
 */

/** One row of the admin_members() RPC (migration 0014). */
export interface MemberRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  city: string | null;
  country: string | null;
  email: string | null;
  banned_until: string | null;
  is_admin: boolean | null;
  total_points: number | null;
  registrations: number | null;
  check_ins: number | null;
}

/**
 * Search words from free text, with PostgREST filter syntax stripped (same
 * characters as searchMembers in participants-admin.ts) so a word can go
 * into an .or() filter string as-is.
 */
export function memberSearchWords(query: string): string[] {
  return query
    .replace(/[%,().*\\:"']/g, " ")
    .trim()
    .slice(0, 60)
    .split(/\s+/)
    .filter((word) => word.length >= 2);
}

const SEARCH_COLUMNS = ["first_name", "last_name", "email", "city"] as const;

/** Rows where every word appears in the name, email or city ("Sara Kim"). */
export function matchMembers<T extends Pick<MemberRow, (typeof SEARCH_COLUMNS)[number]>>(
  rows: readonly T[],
  words: readonly string[],
): T[] {
  const lower = words.map((w) => w.toLowerCase());
  return rows.filter((row) => {
    const haystack = SEARCH_COLUMNS.map((c) => row[c] ?? "").join(" ").toLowerCase();
    return lower.every((word) => haystack.includes(word));
  });
}

/** A member as find_members returns it. */
export function memberHit(row: MemberRow, now = Date.now()) {
  return {
    id: row.id,
    name: displayName(row),
    email: realEmail(row.email),
    city: row.city,
    points: row.total_points ?? 0,
    registrations: row.registrations ?? 0,
    check_ins: row.check_ins ?? 0,
    is_admin: Boolean(row.is_admin),
    blocked: row.banned_until != null && Date.parse(row.banned_until) > now,
  };
}

export interface PeopleEvent {
  slug: string;
  title: string;
  event_date: string;
  is_past: boolean;
  /** null = unlimited. */
  capacity: number | null;
}

/**
 * list_event_people. `registered` (every registration, sign-up order) and
 * `checked_in` (every check-in, walk-ins included) keep the tool's original
 * `{ name, at }` entries (ISO timestamps) with member ids and status added;
 * on top: capacity, counts, the confirmed list, the waitlist (in order, with
 * positions) and the walk-ins. `people` comes from buildParticipants().
 */
export function eventPeople(event: PeopleEvent, people: readonly Participant[]) {
  const counts = countParticipants(people);
  const byTime = (key: "registeredAt" | "checkedInAt") => (a: Participant, b: Participant) =>
    (a[key] ?? "").localeCompare(b[key] ?? "");

  return {
    event: { slug: event.slug, title: event.title, date: event.event_date, is_past: event.is_past },
    capacity: event.capacity ?? "unlimited",
    ...(event.capacity != null ? { spots_left: Math.max(0, event.capacity - counts.registered) } : {}),
    counts: {
      registered: counts.registered + counts.waitlisted,
      confirmed: counts.registered,
      waitlisted: counts.waitlisted,
      checked_in: counts.checkedIn,
      walk_ins: counts.walkIns,
      // Confirmed but never checked in: only meaningful once it's over.
      ...(event.is_past ? { no_shows: counts.noShows } : {}),
    },
    registered: people
      .filter((p) => p.registeredAt != null)
      .sort(byTime("registeredAt"))
      .map((p) => ({
        name: p.name,
        at: p.registeredAt,
        member_id: p.profileId,
        status: p.registrationStatus,
        ...(p.waitlistPosition != null ? { waitlist_position: p.waitlistPosition } : {}),
      })),
    checked_in: people
      .filter((p) => p.checkedInAt != null)
      .sort(byTime("checkedInAt"))
      .map((p) => ({
        name: p.name,
        at: p.checkedInAt,
        member_id: p.profileId,
        manual: p.checkedInByAdmin,
        walk_in: p.status === "walk_in",
      })),
    confirmed: people
      .filter((p) => p.registrationStatus === "confirmed")
      .map((p) => ({
        member_id: p.profileId,
        name: p.name,
        email: p.email,
        added_by_admin: p.addedByAdmin,
        via_strava: p.viaStrava,
        checked_in: p.checkedInAt != null,
      })),
    waitlisted: people
      .filter((p) => p.registrationStatus === "waitlisted")
      .map((p) => ({
        position: p.waitlistPosition,
        member_id: p.profileId,
        name: p.name,
        email: p.email,
        added_by_admin: p.addedByAdmin,
        via_strava: p.viaStrava,
        checked_in: p.checkedInAt != null,
      })),
    walk_ins: people
      .filter((p) => p.status === "walk_in")
      .map((p) => ({
        member_id: p.profileId,
        name: p.name,
        email: p.email,
        at: p.checkedInAt,
        manual: p.checkedInByAdmin,
      })),
  };
}
