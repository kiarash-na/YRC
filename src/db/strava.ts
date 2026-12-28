import { onlyAdmin, onlyServer, ownOrAdmin, type Admin, type Member, type Server } from "./access";
import { all, batch, decode, first, isDuplicate, NOW, sql, update, type Value } from "./client";
import type { ProfileRow } from "./members";
import { berlinDay, dbTime } from "./time";

/** Strava: who is linked, the keys, and the joins members let us look at. */

export interface StravaKeys {
  access_token: string;
  refresh_token: string;
  expires_at: string;
  scope?: string | null;
}

export async function findByAthlete(as: Server, athleteId: number): Promise<string | null> {
  onlyServer(as);
  return (await first<{ id: string }>(`SELECT id FROM profiles WHERE strava_athlete_id = ?1`, [athleteId]))?.id ?? null;
}

type StravaFields = Pick<ProfileRow, "first_name" | "last_name" | "avatar_url" | "city" | "country">;

const keyRow = (profileId: string, keys: StravaKeys) =>
  sql(
    `INSERT INTO strava_tokens (profile_id, access_token, refresh_token, expires_at, scope) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (profile_id) DO UPDATE SET access_token = excluded.access_token, refresh_token = excluded.refresh_token,
       expires_at = excluded.expires_at, scope = excluded.scope`,
    [profileId, keys.access_token, keys.refresh_token, dbTime(keys.expires_at), keys.scope ?? null],
  );

/** Athlete number, profile fields, the keys, and the account row (number only) of one member. */
const linkRows = (profileId: string, athleteId: number, fields: StravaFields, keys: StravaKeys) => [
  update("profiles", ["strava_athlete_id", "first_name", "last_name", "avatar_url", "city", "country"], profileId, {
    ...fields,
    strava_athlete_id: athleteId,
  }),
  keyRow(profileId, keys),
  sql(`DELETE FROM "account" WHERE "userId" = ?1 AND "providerId" = 'strava' AND "accountId" <> ?2`, [profileId, String(athleteId)]),
  sql(
    `INSERT INTO "account" (id, "accountId", "providerId", "userId", "createdAt", "updatedAt")
     SELECT ?1, ?2, 'strava', ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE NOT EXISTS (SELECT 1 FROM "account" WHERE "userId" = ?3 AND "providerId" = 'strava')`,
    [crypto.randomUUID(), String(athleteId), profileId],
  ),
];

/** What a sign-in or a link brings, for a member who exists. All or nothing. */
export async function saveStravaLink(
  as: Server,
  profileId: string,
  athleteId: number,
  fields: StravaFields,
  keys: StravaKeys,
): Promise<"ok" | "taken"> {
  onlyServer(as);
  try {
    await batch(...linkRows(profileId, athleteId, fields, keys));
    return "ok";
  } catch (error) {
    if (isDuplicate(error)) return "taken";
    throw error;
  }
}

/**
 * A new member by Strava, on an invented address. It counts as confirmed, or
 * the first mail link would throw the Strava sign-in away; it never counts for
 * an admin seat. Null when the number or the address is taken.
 */
export async function createStravaMember(
  as: Server,
  email: string,
  athleteId: number,
  fields: StravaFields,
  keys: StravaKeys,
): Promise<string | null> {
  onlyServer(as);
  const id = crypto.randomUUID();
  try {
    await batch(
      sql(
        `INSERT INTO "user" (id, email, "emailVerified", "createdAt", "updatedAt")
         VALUES (?1, ?2, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
        [id, email],
      ),
      ...linkRows(id, athleteId, fields, keys),
    );
    return id;
  } catch (error) {
    if (isDuplicate(error)) return null;
    throw error;
  }
}

export async function stravaKeys(as: Server, profileId: string): Promise<Required<StravaKeys> | null> {
  onlyServer(as);
  return first(`SELECT access_token, refresh_token, expires_at, scope FROM strava_tokens WHERE profile_id = ?1`, [profileId]);
}

/** A renewed key, only over the one it was renewed from: Strava may already have given a newer one. */
export async function renewStravaKeys(as: Server, profileId: string, usedRefreshToken: string, keys: StravaKeys): Promise<boolean> {
  onlyServer(as);
  const [changed] = await batch(
    sql(
      `UPDATE strava_tokens SET access_token = ?3, refresh_token = ?4, expires_at = ?5 WHERE profile_id = ?1 AND refresh_token = ?2 RETURNING profile_id`,
      [profileId, usedRefreshToken, keys.access_token, keys.refresh_token, dbTime(keys.expires_at)],
    ),
  );
  return changed.length > 0;
}

// ---------------------------------------------------------------------------
// Joins: the member's own switch
// ---------------------------------------------------------------------------

const LINKED = `EXISTS (SELECT 1 FROM profiles p JOIN strava_tokens t ON t.profile_id = p.id WHERE p.id = ?1 AND p.strava_athlete_id IS NOT NULL)`;

export interface JoinSync {
  linked: boolean;
  enabled: boolean;
  enabled_at: string | null;
  checked_at: string | null;
  error: string | null;
}

export async function myJoinSync(as: Member): Promise<JoinSync> {
  ownOrAdmin(as, as.id);
  const row = await first<Record<string, unknown>>(
    `SELECT ${LINKED} AS linked, s.profile_id IS NOT NULL AS enabled, s.enabled_at, s.checked_at, s.error
     FROM (SELECT 1) LEFT JOIN strava_join_sync s ON s.profile_id = ?1`,
    [as.id],
  );
  return decode(row!, { flags: ["linked", "enabled"] });
}

/** Consent. Turning it off forgets the joins seen; sign-ups stay. */
export async function setJoinSync(as: Member, enabled: boolean): Promise<"enabled" | "disabled" | "no_strava"> {
  ownOrAdmin(as, as.id);
  if (!enabled) {
    await dropConsent(as.id);
    return "disabled";
  }
  const [on] = await batch(
    sql(
      `INSERT INTO strava_join_sync (profile_id) SELECT ?1 WHERE ${LINKED}
       ON CONFLICT (profile_id) DO UPDATE SET error = NULL, checked_at = NULL RETURNING profile_id`,
      [as.id],
    ),
  );
  return on.length ? "enabled" : "no_strava";
}

const dropConsent = (profileId: string) =>
  batch(
    sql(`DELETE FROM strava_event_joins WHERE profile_id = ?1`, [profileId]),
    sql(`DELETE FROM strava_join_sync WHERE profile_id = ?1`, [profileId]),
  );

/** Strava isn't linked any more: nothing to look at, ever. */
export async function forgetJoins(as: Server, profileId: string): Promise<void> {
  onlyServer(as);
  await dropConsent(profileId);
}

export async function seenJoins(
  as: Member,
): Promise<{ seen_at: string; events: { title: string; slug: string; event_date: string } }[]> {
  ownOrAdmin(as, as.id);
  const rows = await all<Record<string, unknown>>(
    `SELECT j.seen_at, json_object('title', e.title, 'slug', e.slug, 'event_date', e.event_date) AS events
     FROM strava_event_joins j JOIN events e ON e.id = j.event_id WHERE j.profile_id = ?1 ORDER BY j.seen_at`,
    [as.id],
  );
  return rows.map((row) => decode(row, { json: ["events"] }));
}

// ---------------------------------------------------------------------------
// Joins: the check
// ---------------------------------------------------------------------------

/** Upcoming events with a link to an event of a Strava club. The caller reads the number out of the link. */
export async function stravaLinkedEvents(as: Admin | Server): Promise<{ id: string; event_date: string; registration_url: string }[]> {
  onlyAdmin(as);
  return all(
    `SELECT id, event_date, registration_url FROM events
     WHERE is_past = 0 AND registration_url LIKE '%strava.com/clubs/%/group_events/%' ORDER BY event_date, id LIMIT 200`,
  );
}

/** Joins are only needed while an event is upcoming. */
export async function dropOverJoins(as: Server, now?: Date): Promise<number> {
  onlyServer(as);
  const [gone] = await batch(
    sql(
      `DELETE FROM strava_event_joins WHERE event_id IN (SELECT id FROM events WHERE is_past = 1 OR ?1 > coalesce(end_date, event_date)) RETURNING event_id`,
      [berlinDay(now)],
    ),
  );
  return gone.length;
}

/** Everybody who agreed, longest unchecked first. */
export async function joinSyncMembers(as: Admin | Server, limit = 500): Promise<{ profile_id: string; checked_at: string | null }[]> {
  onlyAdmin(as);
  return all(`SELECT profile_id, checked_at FROM strava_join_sync ORDER BY checked_at NULLS FIRST, profile_id LIMIT ?1`, [limit]);
}

export async function noteChecked(as: Server, profileId: string, error: string | null): Promise<void> {
  onlyServer(as);
  await batch(sql(`UPDATE strava_join_sync SET checked_at = ${NOW}, error = ?2 WHERE profile_id = ?1`, [profileId, error]));
}

/** One run at a time. False when another one holds the lock; a crashed one lets go after `ms`. */
export async function lockJoinSweep(as: Admin | Server, ms: number, now = new Date()): Promise<boolean> {
  onlyAdmin(as);
  const [got] = await batch(
    sql(`UPDATE strava_join_sync_state SET running_until = ?2 WHERE id = 1 AND (running_until IS NULL OR running_until < ?1) RETURNING id`, [
      dbTime(now),
      dbTime(now.getTime() + ms),
    ]),
  );
  return got.length > 0;
}

export interface SweepState {
  last_run_at: string | null;
  last_checked: number;
  last_changes: number;
  last_error: string | null;
  read_usage: string | null;
}

export async function finishJoinSweep(
  as: Admin | Server,
  result: { checked: number; changes: number; error: string | null; readUsage: string | null },
): Promise<void> {
  onlyAdmin(as);
  await batch(
    sql(
      `UPDATE strava_join_sync_state SET running_until = NULL, last_run_at = ${NOW}, last_checked = ?1, last_changes = ?2, last_error = ?3,
         read_usage = coalesce(?4, read_usage), read_usage_at = CASE WHEN ?4 IS NULL THEN read_usage_at ELSE ${NOW} END WHERE id = 1`,
      [result.checked, result.changes, result.error, result.readUsage] satisfies Value[],
    ),
  );
}

export async function noteReadUsage(as: Server, usage: string): Promise<void> {
  onlyServer(as);
  await batch(sql(`UPDATE strava_join_sync_state SET read_usage = ?1, read_usage_at = ${NOW} WHERE id = 1`, [usage]));
}

export async function joinSweepState(as: Admin | Server): Promise<SweepState & { members: number }> {
  onlyAdmin(as);
  return (await first<SweepState & { members: number }>(
    `SELECT last_run_at, last_checked, last_changes, last_error, read_usage, (SELECT count(*) FROM strava_join_sync) AS members
     FROM strava_join_sync_state WHERE id = 1`,
  ))!;
}
