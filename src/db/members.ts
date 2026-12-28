import { NotAllowed, onlyAdmin, onlyServer, ownOrAdmin, type Actor, type Admin, type Member, type Server } from "./access";
import { all, batch, decode, first, isDuplicate, list, NOW, sql, update, type Value } from "./client";
import { berlinDay, dbTime } from "./time";

/** Members, their sign-in and the admin seats. */

/** Strava gives no address, so these sign-ins have an invented one. It proves nothing. */
const INVENTED = "%@strava.yasrise.run";
const isReal = (column: string) => `${column} NOT LIKE '${INVENTED}'`;

/**
 * Whether the member `u` with profile `p` holds a seat: by linked Strava
 * number, or by an address that is confirmed and not an invented one.
 */
const SEAT = `(SELECT s.id FROM admins s WHERE (s.strava_athlete_id IS NOT NULL AND s.strava_athlete_id = p.strava_athlete_id)
  OR (u.email_confirmed_at IS NOT NULL AND ${isReal("u.email")} AND lower(s.email) = lower(u.email)) LIMIT 1)`;

export interface ProfileRow {
  id: string;
  strava_athlete_id: number | null;
  first_name: string;
  last_name: string;
  avatar_url: string | null;
  city: string | null;
  country: string | null;
  created_at: string;
  updated_at: string;
  leaderboard_opt_out: boolean;
}
const asProfile = (row: Record<string, unknown>) => decode<ProfileRow>(row, { flags: ["leaderboard_opt_out"] });

export async function getProfile(as: Actor, id: string): Promise<ProfileRow | null> {
  ownOrAdmin(as, id);
  const row = await first<Record<string, unknown>>(`SELECT * FROM profiles WHERE id = ?1`, [id]);
  return row && asProfile(row);
}

/** A member may change their own name, place and visibility; the rest comes from Strava. */
export async function updateProfile(
  as: Actor,
  id: string,
  row: Partial<Pick<ProfileRow, "first_name" | "last_name" | "city" | "country" | "leaderboard_opt_out">>,
): Promise<boolean> {
  ownOrAdmin(as, id);
  const [changed] = await batch(
    update("profiles", ["first_name", "last_name", "city", "country", "leaderboard_opt_out"], id, row, "WHERE id = ?1 RETURNING id"),
  );
  return changed.length > 0;
}

export async function namesOf(as: Admin | Server, ids: readonly string[]): Promise<Map<string, { first_name: string; last_name: string }>> {
  onlyAdmin(as);
  const rows = await all<{ id: string; first_name: string; last_name: string }>(
    `SELECT id, first_name, last_name FROM profiles WHERE id IN (SELECT value FROM json_each(?1))`,
    [list(ids)],
  );
  return new Map(rows.map((row) => [row.id, row]));
}

/** Whether some member shows this photo. Public, says nothing about who. */
export async function isMemberPhoto(url: string): Promise<boolean> {
  return (await first(`SELECT 1 AS yes FROM profiles WHERE avatar_url = ?1 LIMIT 1`, [url])) !== null;
}

export async function memberCount(as: Admin): Promise<number> {
  onlyAdmin(as);
  return (await first<{ n: number }>(`SELECT count(*) AS n FROM profiles`))!.n;
}

// ---------------------------------------------------------------------------
// The members list
// ---------------------------------------------------------------------------

export interface MemberListRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  city: string | null;
  country: string | null;
  created_at: string;
  leaderboard_opt_out: boolean;
  strava_athlete_id: number | null;
  /** Empty for invented addresses. */
  email: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
  is_admin: boolean;
  total_points: number;
  registrations: number;
  check_ins: number;
  last_check_in_at: string | null;
}

/**
 * All members (the old function admin_members). Searching and sorting happen
 * in src/lib/members.ts, because SQLite knows no umlauts.
 */
export async function memberList(as: Admin | Server): Promise<MemberListRow[]> {
  onlyAdmin(as);
  const rows = await all<Record<string, unknown>>(
    `WITH points AS (SELECT profile_id, sum(points) AS total FROM score_entries GROUP BY profile_id),
       booked AS (SELECT profile_id, count(*) AS n FROM event_registrations GROUP BY profile_id),
       visits AS (SELECT profile_id, count(*) AS n, max(checked_in_at) AS last FROM event_attendance GROUP BY profile_id)
     SELECT p.id, p.first_name, p.last_name, p.avatar_url, p.city, p.country, p.created_at, p.leaderboard_opt_out, p.strava_athlete_id,
       CASE WHEN ${isReal("u.email")} THEN u.email END AS email, u.last_sign_in_at, u.banned_until,
       ${SEAT} IS NOT NULL AS is_admin, coalesce(points.total, 0) AS total_points, coalesce(booked.n, 0) AS registrations,
       coalesce(visits.n, 0) AS check_ins, visits.last AS last_check_in_at
     FROM profiles p JOIN "user" u ON u.id = p.id
       LEFT JOIN points ON points.profile_id = p.id LEFT JOIN booked ON booked.profile_id = p.id LEFT JOIN visits ON visits.profile_id = p.id
     ORDER BY p.created_at DESC, p.id`,
  );
  return rows.map((row) => decode(row, { flags: ["leaderboard_opt_out", "is_admin"] }));
}

// ---------------------------------------------------------------------------
// One member: bookings, check-ins, points
// ---------------------------------------------------------------------------

export interface MemberEventRow {
  id: string;
  title: string;
  slug: string;
  event_date: string;
  end_date: string | null;
  city: string;
  is_past: boolean;
}
const EVENT = `CASE WHEN e.id IS NOT NULL THEN json_object('id', e.id, 'title', e.title, 'slug', e.slug, 'event_date', e.event_date,
  'end_date', e.end_date, 'city', e.city, 'is_past', json(CASE e.is_past WHEN 1 THEN 'true' ELSE 'false' END)) END AS events`;

export interface MemberRegistrationRow {
  event_id: string;
  created_at: string;
  status: "confirmed" | "waitlisted";
  added_by: string | null;
  promoted_at: string | null;
  via_strava: boolean;
  /** Place on the waitlist, from 1. */
  waitlist_position: number | null;
  events: MemberEventRow;
}
export interface MemberAttendanceRow {
  event_id: string;
  checked_in_at: string;
  checked_in_by: string | null;
  events: MemberEventRow;
}
export interface MemberPointsRow {
  id: string;
  action_key: string;
  points: number;
  note: string | null;
  created_by: string | null;
  created_at: string;
  events: MemberEventRow | null;
  score_actions: { description: string };
}

export async function memberRegistrations(as: Actor, id: string): Promise<MemberRegistrationRow[]> {
  ownOrAdmin(as, id);
  const rows = await all<Record<string, unknown>>(
    `SELECT r.event_id, r.created_at, r.status, r.added_by, r.promoted_at, r.via_strava, ${EVENT},
       CASE WHEN r.status = 'waitlisted' THEN (SELECT count(*) + 1 FROM event_registrations w
         WHERE w.event_id = r.event_id AND w.status = 'waitlisted' AND (w.created_at, w.id) < (r.created_at, r.id)) END AS waitlist_position
     FROM event_registrations r JOIN events e ON e.id = r.event_id WHERE r.profile_id = ?1 ORDER BY r.created_at, r.id`,
    [id],
  );
  return rows.map((row) => decode(row, { flags: ["via_strava"], json: ["events"] }));
}

/** Newest first. */
export async function memberAttendance(as: Actor, id: string): Promise<MemberAttendanceRow[]> {
  ownOrAdmin(as, id);
  const rows = await all<Record<string, unknown>>(
    `SELECT a.event_id, a.checked_in_at, a.checked_in_by, ${EVENT}
     FROM event_attendance a JOIN events e ON e.id = a.event_id WHERE a.profile_id = ?1 ORDER BY a.checked_in_at DESC, a.id`,
    [id],
  );
  return rows.map((row) => decode(row, { json: ["events"] }));
}

/** Newest first. */
export async function memberPoints(as: Actor, id: string, limit = -1): Promise<MemberPointsRow[]> {
  ownOrAdmin(as, id);
  const rows = await all<Record<string, unknown>>(
    `SELECT s.id, s.action_key, s.points, s.note, s.created_by, s.created_at, ${EVENT}, json_object('description', a.description) AS score_actions
     FROM score_entries s JOIN score_actions a ON a.key = s.action_key LEFT JOIN events e ON e.id = s.event_id
     WHERE s.profile_id = ?1 ORDER BY s.created_at DESC, s.id LIMIT ?2`,
    [id, limit],
  );
  return rows.map((row) => decode(row, { json: ["events", "score_actions"] }));
}

// ---------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------

export interface LoginRow {
  id: string;
  email: string;
  created_at: string;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
  /** When confirmation mails went out. */
  email_verify_sent_at: unknown;
}

export async function getLogin(as: Actor, id: string): Promise<LoginRow | null> {
  ownOrAdmin(as, id);
  const row = await first<Record<string, unknown>>(
    `SELECT id, email, created_at, email_confirmed_at, last_sign_in_at, banned_until, email_verify_sent_at FROM "user" WHERE id = ?1`,
    [id],
  );
  return row && decode<LoginRow>(row, { json: ["email_verify_sent_at"] });
}

/** Address of each member, the invented ones included. */
export async function emailsOf(as: Admin | Server, ids: readonly string[]): Promise<Map<string, string>> {
  onlyAdmin(as);
  const rows = await all<{ id: string; email: string }>(`SELECT id, email FROM "user" WHERE id IN (SELECT value FROM json_each(?1))`, [list(ids)]);
  return new Map(rows.map((row) => [row.id, row.email]));
}

export async function findByEmail(as: Server, email: string): Promise<string | null> {
  onlyServer(as);
  return (await first<{ id: string }>(`SELECT p.id FROM profiles p JOIN "user" u ON u.id = p.id WHERE lower(u.email) = ?1`, [email.trim().toLowerCase()]))?.id ?? null;
}

/** Whether a new session may start. */
export async function isBlockedNow(as: Server, id: string): Promise<boolean> {
  onlyServer(as);
  return (await first(`SELECT 1 AS yes FROM "user" WHERE id = ?1 AND banned_until > ${NOW}`, [id])) !== null;
}

/** What the login mail needs to know about an address. */
export async function loginState(as: Server, email: string): Promise<"new" | "known" | "blocked"> {
  onlyServer(as);
  const row = await first<{ confirmed: number; blocked: number }>(
    `SELECT "emailVerified" AS confirmed, coalesce(banned_until > ${NOW}, 0) AS blocked FROM "user" WHERE email = ?1`,
    [email],
  );
  if (row?.blocked) return "blocked";
  return row?.confirmed ? "known" : "new";
}

/**
 * One action per key and time span. Answers 0 when it may go ahead, otherwise
 * the seconds left. Uses the table of Better Auth's limits (dropOldSignIns clears it).
 */
export async function claimPause(as: Server, key: string, seconds: number, now = Date.now()): Promise<number> {
  onlyServer(as);
  const [made, rows] = await batch(
    sql(
      `INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (key) DO UPDATE SET "lastRequest" = excluded."lastRequest" WHERE "lastRequest" <= ?4 RETURNING key`,
      [crypto.randomUUID(), key, now, now - seconds * 1000],
    ),
    sql(`SELECT "lastRequest" AS last FROM "rateLimit" WHERE key = ?1`, [key]),
  );
  if (made.length) return 0;
  return Math.min(seconds, Math.max(1, Math.ceil((Number(rows[0]?.last ?? now) + seconds * 1000 - now) / 1000)));
}

/** A login link ends when a newer one went out. Other rows of this table aren't JSON, hence the CASE. */
export async function dropOlderLinks(as: Server, email: string): Promise<void> {
  onlyServer(as);
  const links = `SELECT id FROM verification
    WHERE CASE WHEN json_valid(value) THEN json_extract(value, '$.type') = 'magic-link' AND json_extract(value, '$.email') = ?1 END`;
  await batch(sql(`DELETE FROM verification WHERE id IN (${links}) AND id <> (${links} ORDER BY "createdAt" DESC, rowid DESC LIMIT 1)`, [email]));
}

/** The action failed, so it may be tried again at once. */
export async function releasePause(as: Server, key: string): Promise<void> {
  onlyServer(as);
  await batch(sql(`DELETE FROM "rateLimit" WHERE key = ?1`, [key]));
}

/** Signs the member out on every device. */
export async function endSessions(as: Member): Promise<void> {
  ownOrAdmin(as, as.id);
  await batch(sql(`DELETE FROM "session" WHERE "userId" = ?1`, [as.id]));
}

export async function noteSignIn(as: Server, id: string): Promise<void> {
  onlyServer(as);
  await batch(sql(`UPDATE "user" SET last_sign_in_at = ${NOW} WHERE id = ?1`, [id]));
}

/** Blocks until a day far away and ends every open session, or lifts the block. Nobody blocks themselves. */
export async function setBlocked(as: Admin, id: string, until: Date | null): Promise<boolean> {
  onlyAdmin(as);
  if (until && as.id === id) throw new NotAllowed();
  const [changed] = await batch(
    sql(`UPDATE "user" SET banned_until = ?2 WHERE id = ?1 RETURNING id`, [id, until && dbTime(until)]),
    ...(until ? [sql(`DELETE FROM "session" WHERE "userId" = ?1`, [id])] : []),
  );
  return changed.length > 0;
}

/** Any seat with the member's Strava number or address, confirmed or not: here it only stops something. */
const ANY_SEAT = `EXISTS (SELECT 1 FROM admins s, "user" u LEFT JOIN profiles p ON p.id = u.id
  WHERE u.id = ?1 AND (s.strava_athlete_id = p.strava_athlete_id OR lower(trim(s.email)) = lower(u.email)))`;
const ADDRESS = `(SELECT lower(email) FROM "user" WHERE id = ?1)`;

export type DeleteResult = { status: "deleted"; freed: string[] } | { status: "seat" | "not_found" };

/**
 * The whole account: profile, keys, points, sign-ups and check-ins go with it,
 * also open login links and kept mails. `freed` are the coming events where a
 * place became free. Refused while the member holds an admin seat.
 */
export async function deleteMember(as: Actor, id: string, now?: Date): Promise<DeleteResult> {
  ownOrAdmin(as, id);
  const [seat, events, , , gone] = await batch(
    sql(`SELECT ${ANY_SEAT} AS held`, [id]),
    sql(
      `SELECT e.id FROM event_registrations r JOIN events e ON e.id = r.event_id
       WHERE r.profile_id = ?1 AND r.status = 'confirmed' AND e.is_past = 0 AND ?2 <= coalesce(e.end_date, e.event_date)
       ORDER BY e.event_date, e.id`,
      [id, berlinDay(now)],
    ),
    // Other rows of this table aren't JSON, hence the CASE.
    sql(
      `DELETE FROM verification WHERE NOT ${ANY_SEAT} AND CASE WHEN json_valid(value)
         THEN json_extract(value, '$.type') = 'magic-link' AND lower(json_extract(value, '$.email')) = ${ADDRESS} END`,
      [id],
    ),
    sql(
      `DELETE FROM mail_outbox WHERE NOT ${ANY_SEAT} AND EXISTS (SELECT 1 FROM json_each(mail_outbox.recipients) t
         WHERE lower(t.value) = ${ADDRESS} OR instr(lower(t.value), '<' || ${ADDRESS} || '>') > 0)`,
      [id],
    ),
    sql(`DELETE FROM "user" WHERE id = ?1 AND NOT ${ANY_SEAT} RETURNING id`, [id]),
  );
  if (gone.length) return { status: "deleted", freed: events.map((event) => String(event.id)) };
  return { status: seat[0].held ? "seat" : "not_found" };
}

export async function noteVerifyMails(as: Server, id: string, history: readonly unknown[]): Promise<void> {
  onlyServer(as);
  await batch(sql(`UPDATE "user" SET email_verify_sent_at = ?2 WHERE id = ?1`, [id, JSON.stringify(history)]));
}

/** Puts an address in place of the invented one; the caller has checked the signed link. A real address stays. */
export async function setContactEmail(as: Server, id: string, email: string): Promise<"ok" | "taken" | "already_set"> {
  onlyServer(as);
  try {
    const [changed] = await batch(
      sql(
        `UPDATE "user" SET email = ?2, "emailVerified" = 1, "updatedAt" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), email_confirmed_at = ${NOW}
         WHERE id = ?1 AND email LIKE '${INVENTED}' RETURNING id`,
        [id, email.trim().toLowerCase()],
      ),
    );
    return changed.length ? "ok" : "already_set";
  } catch (error) {
    if (isDuplicate(error)) return "taken";
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Admin seats: at most three, the database refuses a fourth
// ---------------------------------------------------------------------------

export interface SeatRow {
  id: string;
  email: string;
  strava_athlete_id: number | null;
  created_at: string;
}

/** The seat this member holds, or nothing. The one place that decides who is an admin. */
export async function seatOf(as: Server, id: string): Promise<SeatRow | null> {
  onlyServer(as);
  return first(
    `SELECT a.* FROM profiles p JOIN "user" u ON u.id = p.id JOIN admins a ON a.id = ${SEAT}
     WHERE p.id = ?1 AND (u.banned_until IS NULL OR u.banned_until <= ${NOW})`,
    [id],
  );
}

export async function seats(as: Admin | Server): Promise<SeatRow[]> {
  onlyAdmin(as);
  return all(`SELECT * FROM admins ORDER BY created_at, id`);
}

export async function addSeat(as: Admin, email: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`INSERT INTO admins (email) VALUES (?1)`, [email.toLowerCase()]));
}

export async function linkSeat(as: Admin, id: string, athleteId: number): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`UPDATE admins SET strava_athlete_id = ?2 WHERE id = ?1`, [id, athleteId]));
}

export async function removeSeat(as: Admin, id: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`DELETE FROM admins WHERE id = ?1`, [id] satisfies Value[]));
}

/** What signing in leaves behind: ended sessions, used-up links, counts per network (kept a day). */
export async function dropOldSignIns(as: Server, now = new Date()): Promise<void> {
  onlyServer(as);
  const over = now.toISOString();
  await batch(
    sql(`DELETE FROM session WHERE "expiresAt" < ?1`, [over]),
    sql(`DELETE FROM verification WHERE "expiresAt" < ?1`, [over]),
    sql(`DELETE FROM "rateLimit" WHERE "lastRequest" < ?1`, [now.getTime() - 86_400_000]),
  );
}
