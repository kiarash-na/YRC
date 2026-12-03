import { countParticipants, displayName, formatBerlinDateTime, realEmail, type Participant } from "@/lib/participants";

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
 * list_event_people: confirmed spots, the waitlist (in order, with
 * positions), who checked in (registered) and walk-ins, plus capacity and
 * counts. `people` comes from buildParticipants(). Times are Berlin
 * wall-clock ("3 Dec, 18:42").
 */
export function eventPeople(event: PeopleEvent, people: readonly Participant[]) {
  const counts = countParticipants(people);
  const at = (iso: string | null) => (iso ? formatBerlinDateTime(iso) : null);
  const by = (p: Participant) => ({ member_id: p.profileId, name: p.name });

  return {
    event: { slug: event.slug, title: event.title, date: event.event_date, is_past: event.is_past },
    capacity: event.capacity ?? "unlimited",
    ...(event.capacity != null ? { spots_left: Math.max(0, event.capacity - counts.registered) } : {}),
    counts: {
      confirmed: counts.registered,
      waitlisted: counts.waitlisted,
      checked_in: counts.checkedIn,
      walk_ins: counts.walkIns,
      // Confirmed but never checked in: only meaningful once it's over.
      ...(event.is_past ? { no_shows: counts.noShows } : {}),
    },
    confirmed: people
      .filter((p) => p.registrationStatus === "confirmed")
      .map((p) => ({
        ...by(p),
        email: p.email,
        registered_at: at(p.registeredAt),
        added_by_admin: p.addedByAdmin,
        checked_in: p.checkedInAt != null,
      })),
    waitlisted: people
      .filter((p) => p.registrationStatus === "waitlisted")
      .map((p) => ({
        position: p.waitlistPosition,
        ...by(p),
        email: p.email,
        registered_at: at(p.registeredAt),
        added_by_admin: p.addedByAdmin,
        checked_in: p.checkedInAt != null,
      })),
    checked_in: people
      .filter((p) => p.status === "checked_in")
      .map((p) => ({ ...by(p), at: at(p.checkedInAt), manual: p.checkedInByAdmin })),
    walk_ins: people
      .filter((p) => p.status === "walk_in")
      .map((p) => ({ ...by(p), email: p.email, at: at(p.checkedInAt), manual: p.checkedInByAdmin })),
  };
}
