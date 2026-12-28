import { onlyAdmin, onlyServer, ownOrAdmin, type Admin, type Member, type Server } from "./access";
import { all, batch, list, NOW, sql, type Value } from "./client";
import { berlinDay } from "./time";

/**
 * Places and the waitlist. The old database locked the event's row; here one
 * writer works at a time and a batch runs without anybody in between. So
 * counting and inserting are one statement, everything else is in the same
 * batch, and nothing is decided from a number read earlier.
 *
 * In every statement: ?1 event, ?2 member, ?3 today in Berlin.
 */
const OPEN = `EXISTS (SELECT 1 FROM events o WHERE o.id = ?1 AND o.is_past = 0 AND ?3 <= coalesce(o.end_date, o.event_date))`;
const MEMBER = `EXISTS (SELECT 1 FROM profiles p WHERE p.id = ?2)`;
const mine = (condition = "1") =>
  `EXISTS (SELECT 1 FROM event_registrations m WHERE m.event_id = ?1 AND m.profile_id = ?2 AND ${condition})`;
const count = (status: string) =>
  `(SELECT count(*) FROM event_registrations c WHERE c.event_id = ?1 AND c.status = '${status}')`;

/** Place of the row `r` on the waitlist, from 1; empty when confirmed. */
const POSITION = `CASE WHEN r.status = 'waitlisted' THEN (
  SELECT count(*) + 1 FROM event_registrations w
  WHERE w.event_id = r.event_id AND w.status = 'waitlisted' AND (w.created_at, w.id) < (r.created_at, r.id)
) END`;

/**
 * The time of a sign-up is also its place in the queue. When the clock hasn't
 * moved since the last one, the next microsecond is taken.
 */
const NEXT_PLACE = `(SELECT CASE WHEN last IS NULL OR last < moment THEN moment ELSE
    strftime('%Y-%m-%dT%H:%M:%S', (unixepoch(substr(last, 1, 19)) * 1000000 + substr(last, 21, 6) + 1) / 1000000, 'unixepoch')
    || printf('.%06dZ', (substr(last, 21, 6) + 1) % 1000000) END
  FROM (SELECT ${NOW} AS moment, max(created_at) AS last FROM event_registrations WHERE event_id = ?1))`;

/**
 * Moves the longest waiting into free places, under a condition. `leaving`
 * counts a confirmed member who goes in the next statement of the same batch.
 */
const promote = (condition: string, leaving: 0 | 1 = 0) => `
  UPDATE event_registrations SET status = 'confirmed', promoted_at = ${NOW}
  WHERE id IN (
    SELECT w.id FROM event_registrations w
    WHERE w.event_id = ?1 AND w.status = 'waitlisted' AND ${OPEN} AND ${condition}
    ORDER BY w.created_at, w.id
    LIMIT coalesce((SELECT CASE WHEN e.capacity IS NULL THEN -1
      ELSE max(0, e.capacity + ${leaving} - ${count("confirmed")}) END FROM events e WHERE e.id = ?1), 0)
  ) RETURNING id`;

/** Confirmed while there is space, else waitlisted. */
const insertRow = (condition: string, extra: Record<string, string> = {}, always = "0") => `
  INSERT INTO event_registrations (event_id, profile_id, created_at, status${Object.keys(extra).map((k) => `, ${k}`).join("")})
  SELECT ?1, ?2, ${NEXT_PLACE},
    CASE WHEN ${always} OR e.capacity IS NULL OR ${count("confirmed")} < e.capacity THEN 'confirmed' ELSE 'waitlisted' END
    ${Object.values(extra).map((v) => `, ${v}`).join("")}
  FROM events e
  WHERE e.id = ?1 AND ${OPEN} AND ${MEMBER} AND NOT ${mine()} AND ${condition}
  ON CONFLICT (event_id, profile_id) DO NOTHING RETURNING id`;

const STATE = `SELECT EXISTS (SELECT 1 FROM events WHERE id = ?1) AS found, ${OPEN} AS open, ${MEMBER} AS member,
  r.status, ${POSITION} AS position, r.via_strava
  FROM (SELECT 1) LEFT JOIN event_registrations r ON r.event_id = ?1 AND r.profile_id = ?2`;

interface State {
  found: number;
  open: number;
  member: number;
  status: "confirmed" | "waitlisted" | null;
  position: number | null;
  via_strava: number | null;
}
const state = (rows: Record<string, unknown>[]) => rows[0] as unknown as State;

export type RegisterResult =
  | { status: "registered"; position: null; promoted: number }
  | { status: "waitlisted"; position: number; promoted: number }
  | { status: "closed" | "no_profile" };

/** The member's own sign-up. Doing it twice says how it stands. */
export async function registerForEvent(as: Member, eventId: string, now?: Date): Promise<RegisterResult> {
  ownOrAdmin(as, as.id);
  const values = [eventId, as.id, berlinDay(now)];
  // Free places go to people already waiting before any newcomer.
  const [moved, , after] = await batch(
    sql(promote(`${MEMBER} AND NOT ${mine()}`), values),
    sql(insertRow("1"), values),
    sql(STATE, values),
  );
  const { open, member, status, position } = state(after);
  if (!open) return { status: "closed" };
  if (!member || !status) return { status: "no_profile" };
  const promoted = moved.length;
  return status === "confirmed" ? { status: "registered", position: null, promoted } : { status: "waitlisted", position: position!, promoted };
}

/** A freed place goes to the longest waiting. Cancelling nothing is fine. */
export async function cancelRegistration(
  as: Member,
  eventId: string,
  now?: Date,
): Promise<{ status: "unregistered"; promoted: number } | { status: "closed" }> {
  ownOrAdmin(as, as.id);
  const values = [eventId, as.id, berlinDay(now)];
  const [before, moved] = await batch(
    sql(STATE, values),
    sql(promote(mine("m.status = 'confirmed'"), 1), values),
    sql(`DELETE FROM event_registrations WHERE event_id = ?1 AND profile_id = ?2 AND ${OPEN}`, values),
  );
  return state(before).open ? { status: "unregistered", promoted: moved.length } : { status: "closed" };
}

/** For a batch that also changes the event. */
export const moveUp = (eventId: string, now?: Date) => sql(promote("1"), [eventId, null, berlinDay(now)]);

/** Moves waiting members into free places, for example after the capacity was raised. */
export async function promoteWaitlist(as: Admin | Server, eventId: string, now?: Date): Promise<number> {
  onlyAdmin(as);
  const [moved] = await batch(moveUp(eventId, now));
  return moved.length;
}

export interface MyRegistrationRow {
  event_id: string;
  status: "confirmed" | "waitlisted";
  waitlist_position: number | null;
}

export async function myRegistrations(as: Member, eventIds: readonly string[]): Promise<MyRegistrationRow[]> {
  ownOrAdmin(as, as.id);
  return all(
    `SELECT r.event_id, r.status, ${POSITION} AS waitlist_position FROM event_registrations r
     WHERE r.profile_id = ?1 AND r.event_id IN (SELECT value FROM json_each(?2))`,
    [as.id, list(eventIds.slice(0, 200))],
  );
}

export interface AvailabilityRow {
  event_id: string;
  capacity: number | null;
  confirmed: number;
  waitlisted: number;
}

/** Public: numbers, no names. */
export async function eventAvailability(eventIds: readonly string[]): Promise<AvailabilityRow[]> {
  return all(
    `SELECT e.id AS event_id, e.capacity,
       (SELECT count(*) FROM event_registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS confirmed,
       (SELECT count(*) FROM event_registrations r WHERE r.event_id = e.id AND r.status = 'waitlisted') AS waitlisted
     FROM events e WHERE e.id IN (SELECT value FROM json_each(?1))`,
    [list(eventIds.slice(0, 200))],
  );
}

export type AdminRegisterResult =
  | { status: "registered"; registration_status: "confirmed" | "waitlisted"; position: number | null; promoted: number }
  | { status: "already_registered"; registration_status: "confirmed" | "waitlisted" }
  | { status: "not_found" | "closed" | "no_profile" };

/** `confirm` gives a place even when the event is full. */
export async function adminRegisterMember(
  as: Admin,
  eventId: string,
  profileId: string,
  confirm = false,
  now?: Date,
): Promise<AdminRegisterResult> {
  onlyAdmin(as);
  const values: Value[] = [eventId, profileId, berlinDay(now), as.id];
  const [before, moved, , after] = await batch(
    sql(STATE, values),
    sql(promote(confirm ? "0" : `${MEMBER} AND NOT ${mine()}`), values),
    sql(insertRow("1", { added_by: `(SELECT id FROM "user" WHERE id = ?4)` }, confirm ? "1" : "0"), values),
    sql(STATE, values),
  );
  const was = state(before);
  if (!was.found) return { status: "not_found" };
  if (!was.open) return { status: "closed" };
  if (!was.member) return { status: "no_profile" };
  if (was.status) return { status: "already_registered", registration_status: was.status };
  const is = state(after);
  return { status: "registered", registration_status: is.status!, position: is.position, promoted: moved.length };
}

/** At any time, also after the event. Only an upcoming event moves somebody up. */
export async function adminCancelRegistration(
  as: Admin | Server,
  eventId: string,
  profileId: string,
  now?: Date,
): Promise<{ status: "cancelled"; promoted: number } | { status: "not_registered" }> {
  onlyAdmin(as);
  const values = [eventId, profileId, berlinDay(now)];
  const [before, moved] = await batch(
    sql(STATE, values),
    sql(promote(mine("m.status = 'confirmed'"), 1), values),
    sql(`DELETE FROM event_registrations WHERE event_id = ?1 AND profile_id = ?2`, values),
  );
  return state(before).status ? { status: "cancelled", promoted: moved.length } : { status: "not_registered" };
}

/**
 * True when a confirmed member can go to the waitlist without being moved
 * straight back: fewer free places than people waiting. Moving those people up
 * first doesn't change the answer, so both statements may ask it.
 */
const CAN_WAIT = `${mine("m.status = 'confirmed'")} AND EXISTS (
  SELECT 1 FROM events e WHERE e.id = ?1 AND e.capacity IS NOT NULL
    AND e.capacity - (${count("confirmed")} - 1) <= ${count("waitlisted")})`;

export type SetStatusResult =
  | { status: "updated"; registration_status: "confirmed" | "waitlisted"; promoted: number }
  | { status: "invalid" | "not_registered" | "unlimited" | "has_room" };

/** By hand. To the waitlist means to its end, and the place goes to the longest waiting. */
export async function adminSetRegistrationStatus(
  as: Admin,
  eventId: string,
  profileId: string,
  status: string,
  now?: Date,
): Promise<SetStatusResult> {
  onlyAdmin(as);
  if (status !== "confirmed" && status !== "waitlisted") return { status: "invalid" };
  const values = [eventId, profileId, berlinDay(now)];
  if (status === "confirmed") {
    const [changed] = await batch(
      sql(
        `UPDATE event_registrations SET status = 'confirmed',
           promoted_at = CASE WHEN status = 'waitlisted' THEN ${NOW} ELSE promoted_at END
         WHERE event_id = ?1 AND profile_id = ?2 RETURNING id`,
        values,
      ),
    );
    return changed.length ? { status: "updated", registration_status: "confirmed", promoted: 0 } : { status: "not_registered" };
  }
  const [before, event, moved, changed] = await batch(
    sql(STATE, values),
    sql(`SELECT capacity FROM events WHERE id = ?1`, values),
    sql(promote(CAN_WAIT, 1), values),
    sql(
      `UPDATE event_registrations SET status = 'waitlisted', created_at = ${NEXT_PLACE}, promotion_notified_at = NULL
       WHERE event_id = ?1 AND profile_id = ?2 AND ${CAN_WAIT} RETURNING id`,
      values,
    ),
  );
  const was = state(before).status;
  if (!was) return { status: "not_registered" };
  if (was === "waitlisted") return { status: "updated", registration_status: "waitlisted", promoted: 0 };
  if (event[0]?.capacity == null) return { status: "unlimited" };
  if (!changed.length) return { status: "has_room" };
  return { status: "updated", registration_status: "waitlisted", promoted: moved.length };
}

const CONSENT = `EXISTS (SELECT 1 FROM strava_join_sync s WHERE s.profile_id = ?2)`;
const SEEN = `EXISTS (SELECT 1 FROM strava_event_joins j WHERE j.profile_id = ?2 AND j.event_id = ?1)`;

export type StravaJoinResult =
  | { status: "registered" | "waitlisted"; position: number | null; promoted: number }
  | { status: "cancelled"; promoted: number }
  | { status: "closed" | "not_enabled" | "unchanged" | "already_registered" | "left" };

/**
 * What Strava says about one member and one event, the only way a join there
 * changes something here. Only a change counts: who cancels here stays
 * cancelled while still joined on Strava, and leaving on Strava only cancels a
 * registration that came from there.
 */
export async function applyStravaJoin(
  as: Server,
  profileId: string,
  eventId: string,
  joined: boolean,
  now?: Date,
): Promise<StravaJoinResult> {
  onlyServer(as);
  const values = [eventId, profileId, berlinDay(now)];
  const before = sql(`SELECT ${CONSENT} AS consent, ${SEEN} AS seen`, values);
  const isNew = `${CONSENT} AND NOT ${SEEN}`;

  if (joined) {
    const [facts, was, moved, , , after] = await batch(
      before,
      sql(STATE, values),
      sql(promote(`${MEMBER} AND NOT ${mine()} AND ${isNew}`), values),
      sql(insertRow(isNew, { via_strava: "1" }), values),
      sql(
        `INSERT INTO strava_event_joins (event_id, profile_id) SELECT ?1, ?2 WHERE ${CONSENT} AND ${OPEN}
         ON CONFLICT (profile_id, event_id) DO UPDATE SET seen_at = ${NOW}`,
        values,
      ),
      sql(STATE, values),
    );
    if (!state(was).open) return { status: "closed" };
    if (!facts[0].consent) return { status: "not_enabled" };
    if (facts[0].seen) return { status: "unchanged" };
    if (state(was).status) return { status: "already_registered" };
    const is = state(after);
    return { status: is.status === "confirmed" ? "registered" : "waitlisted", position: is.position, promoted: moved.length };
  }

  const known = `${CONSENT} AND ${SEEN} AND ${OPEN}`;
  const [facts, was, moved] = await batch(
    before,
    sql(STATE, values),
    sql(promote(`${mine("m.status = 'confirmed' AND m.via_strava = 1")} AND ${known}`, 1), values),
    sql(`DELETE FROM event_registrations WHERE event_id = ?1 AND profile_id = ?2 AND via_strava = 1 AND ${known}`, values),
    sql(`DELETE FROM strava_event_joins WHERE event_id = ?1 AND profile_id = ?2 AND ${CONSENT} AND ${OPEN}`, values),
  );
  if (!state(was).open) return { status: "closed" };
  if (!facts[0].consent) return { status: "not_enabled" };
  if (!facts[0].seen) return { status: "unchanged" };
  if (!state(was).status || !state(was).via_strava) return { status: "left" };
  return { status: "cancelled", promoted: moved.length };
}

export interface ParticipantCounts {
  event_id: string;
  capacity: number | null;
  registered: number;
  waitlisted: number;
  checked_in: number;
}

/** The old view event_participant_counts. All events, or one. */
export async function participantCounts(as: Admin | Server, eventIds?: readonly string[]): Promise<ParticipantCounts[]> {
  onlyAdmin(as);
  return all(
    `SELECT e.id AS event_id, e.capacity,
       (SELECT count(*) FROM event_registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS registered,
       (SELECT count(*) FROM event_registrations r WHERE r.event_id = e.id AND r.status = 'waitlisted') AS waitlisted,
       (SELECT count(*) FROM event_attendance a WHERE a.event_id = e.id) AS checked_in
     FROM events e ${eventIds ? "WHERE e.id IN (SELECT value FROM json_each(?1))" : ""}`,
    eventIds ? [list(eventIds)] : [],
  );
}

