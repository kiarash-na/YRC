import { onlyAdmin, onlyServer, ownOrAdmin, type Actor, type Admin, type Member, type Server } from "./access";
import { all, batch, first, sql, update, type Value } from "./client";
import { berlinDay } from "./time";

/** Check-ins and points. Both are written in one batch, so there is never one without the other. */

const PRICE = `(SELECT points FROM score_actions WHERE key = 'event_attendance' AND is_active = 1)`;
/** The adder of a row, empty when that login is gone. */
const by = (n: number) => `(SELECT id FROM "user" WHERE id = ?${n})`;

export interface CheckinEvent {
  title: string;
  slug: string;
  event_date: string;
  location: string;
  city: string;
  window_status: "not_started" | "ended" | "active";
}

/** What a signed-in member sees behind a QR code. The codes themselves never leave the server. */
export async function eventForCheckin(as: Member, token: string, now?: Date): Promise<CheckinEvent | null> {
  ownOrAdmin(as, as.id);
  return first(
    `SELECT e.title, e.slug, e.event_date, e.location, e.city,
       CASE WHEN ?2 < e.event_date THEN 'not_started'
            WHEN ?2 > coalesce(e.end_date, e.event_date) THEN 'ended' ELSE 'active' END AS window_status
     FROM event_checkin_tokens t JOIN events e ON e.id = t.event_id
     WHERE t.token = ?1 AND t.is_active = 1`,
    [token.toLowerCase(), berlinDay(now)],
  );
}

export interface CheckinResult {
  status: "invalid_token" | "not_started" | "event_ended" | "no_profile" | "already_checked_in" | "checked_in";
  points?: number;
  event?: { title: string; slug: string; event_date?: string };
}

/** The only door for a member's own check-in: from midnight of the first day to midnight after the last, in Berlin. */
export async function checkInWithToken(as: Member, token: string, now?: Date): Promise<CheckinResult> {
  ownOrAdmin(as, as.id);
  const values = [token.toLowerCase(), as.id, berlinDay(now)];
  const open = `FROM event_checkin_tokens t JOIN events e ON e.id = t.event_id
    WHERE t.token = ?1 AND t.is_active = 1 AND ?3 >= e.event_date AND ?3 <= coalesce(e.end_date, e.event_date)
      AND EXISTS (SELECT 1 FROM profiles WHERE id = ?2)
      AND NOT EXISTS (SELECT 1 FROM event_attendance a WHERE a.event_id = e.id AND a.profile_id = ?2)`;
  const [before, , added] = await batch(
    sql(
      `SELECT e.title, e.slug, e.event_date, ?3 < e.event_date AS early, ?3 > coalesce(e.end_date, e.event_date) AS late,
         EXISTS (SELECT 1 FROM profiles WHERE id = ?2) AS member, coalesce(${PRICE}, 0) AS points
       FROM event_checkin_tokens t JOIN events e ON e.id = t.event_id WHERE t.token = ?1 AND t.is_active = 1`,
      values,
    ),
    sql(
      `INSERT INTO score_entries (profile_id, action_key, points, event_id)
       SELECT ?2, 'event_attendance', ${PRICE}, e.id ${open} AND ${PRICE} IS NOT NULL`,
      values,
    ),
    sql(`INSERT INTO event_attendance (event_id, profile_id) SELECT e.id, ?2 ${open} RETURNING id`, values),
  );
  const row = before[0] as { title: string; slug: string; event_date: string; early: number; late: number; member: number; points: number } | undefined;
  if (!row) return { status: "invalid_token" };
  const event = { title: row.title, slug: row.slug, event_date: row.event_date };
  if (row.early) return { status: "not_started", event };
  if (row.late) return { status: "event_ended", event };
  if (!row.member) return { status: "no_profile" };
  if (!added.length) return { status: "already_checked_in", event: { title: row.title, slug: row.slug } };
  return { status: "checked_in", points: row.points, event };
}

export interface AdminCheckinResult {
  status: "not_found" | "no_profile" | "not_started" | "already_checked_in" | "checked_in";
  points?: number;
}

/** By hand, from the day of the event on, also afterwards. */
export async function adminCheckIn(as: Admin, eventId: string, profileId: string, now?: Date): Promise<AdminCheckinResult> {
  onlyAdmin(as);
  const values: Value[] = [eventId, profileId, berlinDay(now), as.id];
  const open = `FROM events e WHERE e.id = ?1 AND ?3 >= e.event_date AND EXISTS (SELECT 1 FROM profiles WHERE id = ?2)
    AND NOT EXISTS (SELECT 1 FROM event_attendance a WHERE a.event_id = ?1 AND a.profile_id = ?2)`;
  const [before, , added] = await batch(
    sql(
      `SELECT ?3 < e.event_date AS early, EXISTS (SELECT 1 FROM profiles WHERE id = ?2) AS member, coalesce(${PRICE}, 0) AS points
       FROM events e WHERE e.id = ?1`,
      values,
    ),
    sql(
      `INSERT INTO score_entries (profile_id, action_key, points, event_id, created_by)
       SELECT ?2, 'event_attendance', ${PRICE}, e.id, ${by(4)} ${open} AND ${PRICE} IS NOT NULL`,
      values,
    ),
    sql(`INSERT INTO event_attendance (event_id, profile_id, checked_in_by) SELECT e.id, ?2, ${by(4)} ${open} RETURNING id`, values),
  );
  const row = before[0] as { early: number; member: number; points: number } | undefined;
  if (!row) return { status: "not_found" };
  if (!row.member) return { status: "no_profile" };
  if (row.early) return { status: "not_started" };
  return added.length ? { status: "checked_in", points: row.points } : { status: "already_checked_in" };
}

/** Takes the check-in and its points back. */
export async function adminUndoCheckIn(
  as: Admin,
  eventId: string,
  profileId: string,
): Promise<{ status: "undone"; points_removed: number } | { status: "not_checked_in" }> {
  onlyAdmin(as);
  const values = [eventId, profileId];
  const there = `EXISTS (SELECT 1 FROM event_attendance WHERE event_id = ?1 AND profile_id = ?2)`;
  const [removed, gone] = await batch(
    sql(
      `DELETE FROM score_entries WHERE event_id = ?1 AND profile_id = ?2 AND action_key = 'event_attendance' AND ${there} RETURNING points`,
      values,
    ),
    sql(`DELETE FROM event_attendance WHERE event_id = ?1 AND profile_id = ?2 RETURNING id`, values),
  );
  if (!gone.length) return { status: "not_checked_in" };
  return { status: "undone", points_removed: removed.reduce((sum, row) => sum + Number(row.points), 0) };
}

export type AdjustResult =
  | { status: "adjusted"; id: string; points: number }
  | { status: "invalid_points" | "invalid_note" | "no_profile" };

/** More or fewer points, always with a reason. */
export async function adminAdjustPoints(as: Admin, profileId: string, points: number, note: string): Promise<AdjustResult> {
  onlyAdmin(as);
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 10_000) return { status: "invalid_points" };
  const reason = (note ?? "").replace(/^ +| +$/g, "");
  if (!reason.trim() || [...reason].length > 300) return { status: "invalid_note" };
  const row = await first<{ id: string }>(
    `INSERT INTO score_entries (profile_id, action_key, points, note, created_by)
     SELECT id, 'admin_adjustment', ?2, ?3, ${by(4)} FROM profiles WHERE id = ?1 RETURNING id`,
    [profileId, points, reason, as.id],
  );
  return row ? { status: "adjusted", id: row.id, points } : { status: "no_profile" };
}

/** One-time actions count once; a second time is ignored, and so is an action that is switched off. */
export async function awardOnce(as: Server, profileId: string, actionKey: string): Promise<void> {
  onlyServer(as);
  await batch(
    sql(
      `INSERT INTO score_entries (profile_id, action_key, points)
       SELECT ?1, key, points FROM score_actions WHERE key = ?2 AND is_active = 1 ON CONFLICT DO NOTHING`,
      [profileId, actionKey],
    ),
  );
}

export async function totalPoints(as: Actor, profileId: string): Promise<number> {
  ownOrAdmin(as, profileId);
  const row = await first<{ total: number }>(`SELECT coalesce(sum(points), 0) AS total FROM score_entries WHERE profile_id = ?1`, [profileId]);
  return row?.total ?? 0;
}

export interface LeaderboardRow {
  first_name: string | null;
  avatar_url: string | null;
  total_points: number;
  events_attended: number;
}

const byName = new Intl.Collator("en-US");

/** Public: first names of members who didn't opt out and have something to show. */
export async function leaderboard(limit = 50): Promise<LeaderboardRow[]> {
  const rows = await all<LeaderboardRow>(
    `SELECT * FROM (
       SELECT nullif(p.first_name, '') AS first_name, p.avatar_url,
         (SELECT coalesce(sum(s.points), 0) FROM score_entries s WHERE s.profile_id = p.id) AS total_points,
         (SELECT count(*) FROM event_attendance a WHERE a.profile_id = p.id) AS events_attended
       FROM profiles p WHERE p.leaderboard_opt_out = 0
     ) WHERE total_points > 0 OR events_attended > 0`,
  );
  // SQLite would put "Özlem" after "Zoe".
  return rows
    .sort(
      (a, b) =>
        b.total_points - a.total_points ||
        b.events_attended - a.events_attended ||
        (a.first_name === null ? 1 : 0) - (b.first_name === null ? 1 : 0) ||
        byName.compare(a.first_name ?? "", b.first_name ?? ""),
    )
    .slice(0, Math.min(Math.max(limit, 1), 100));
}

export interface CommunityStatsRow {
  members: number;
  total_strides: number;
  total_checkins: number;
}

/** Public: three numbers. */
export async function communityStats(): Promise<CommunityStatsRow> {
  return (await first<CommunityStatsRow>(
    `SELECT (SELECT count(*) FROM profiles WHERE leaderboard_opt_out = 0) AS members,
       (SELECT coalesce(sum(points), 0) FROM score_entries) AS total_strides,
       (SELECT count(*) FROM event_attendance) AS total_checkins`,
  ))!;
}

export interface ScoreAction {
  key: string;
  points: number;
  description: string;
  is_active: boolean;
  updated_at: string;
}
const asAction = (row: Omit<ScoreAction, "is_active"> & { is_active: number }): ScoreAction => ({ ...row, is_active: row.is_active === 1 });

/** Public: the points menu. */
export async function scoreActions(): Promise<ScoreAction[]> {
  return (await all<Parameters<typeof asAction>[0]>(`SELECT * FROM score_actions ORDER BY key`)).map(asAction);
}

export async function addScoreAction(as: Admin | Server, row: { key: string; points: number; description: string; is_active?: boolean }): Promise<void> {
  onlyAdmin(as);
  await batch(
    sql(`INSERT INTO score_actions (key, points, description, is_active) VALUES (?1, ?2, ?3, ?4)`, [
      row.key,
      row.points,
      row.description,
      row.is_active === false ? 0 : 1,
    ]),
  );
}

export async function updateScoreAction(
  as: Admin | Server,
  key: string,
  row: { points?: number; description?: string; is_active?: boolean },
): Promise<boolean> {
  onlyAdmin(as);
  const [changed] = await batch(
    update("score_actions", ["points", "description", "is_active"], key, row, "WHERE key = ?1 RETURNING key"),
  );
  return changed.length > 0;
}

