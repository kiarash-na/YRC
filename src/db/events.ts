import { onlyAdmin, type Admin, type Server } from "./access";
import { all, batch, decode, first, insert, list, NOW, sql, update, type Value } from "./client";
import { moveUp } from "./registrations";
import { addDays, berlinDay } from "./time";

/** Events, their weekly series and their QR codes. Events are public; writing is for admins. */

export interface EventSummaryRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  event_date: string;
  end_date: string | null;
  location: string;
  city: string;
  category: string;
  registration_url: string | null;
  is_past: boolean;
  recurrence: "weekly" | null;
  series_slug: string | null;
  start_time: string | null;
  gallery: unknown[];
  capacity: number | null;
}
export interface EventRow extends EventSummaryRow {
  body: string;
  created_at: string;
  updated_at: string;
  duration_minutes: number | null;
  meeting_point: string | null;
  finish_point: string | null;
  distance_km: number | null;
  elevation_gain_m: number | null;
  route_notes: string | null;
  what_to_bring: string | null;
  coach_tips: string | null;
  route_gpx_path: string | null;
  route_line: [number, number][] | null;
  overview: string | null;
}

const SUMMARY =
  "id, slug, title, excerpt, cover, event_date, end_date, location, city, category, registration_url, is_past, recurrence, series_slug, start_time, gallery, capacity";
/** Everything a form or the Agent may set. Ids and times are ours. */
const WRITABLE = [
  "slug", "title", "excerpt", "cover", "event_date", "end_date", "location", "city", "category", "registration_url",
  "body", "is_past", "recurrence", "start_time", "duration_minutes", "meeting_point", "finish_point", "distance_km",
  "elevation_gain_m", "route_notes", "what_to_bring", "coach_tips", "route_gpx_path", "route_line", "overview",
  "gallery", "series_slug", "capacity",
] as const;
/** What a new week takes from the week before: all but its own slug, days and whether it is over. */
const COPIED = WRITABLE.filter((column) => !["slug", "event_date", "end_date", "is_past"].includes(column));
/** How many upcoming dates a weekly series keeps open. */
const OPEN_WEEKS = 6;

const SHAPE = { flags: ["is_past"], json: ["gallery", "route_line"] };
const asEvent = <T>(row: Record<string, unknown>) => decode<T>(row, SHAPE);

/** Values the way the columns keep them: 18:30 → 18:30:00, 10.126 → 10.13. */
function tidy(row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  if (typeof out.start_time === "string" && /^\d\d:\d\d$/.test(out.start_time)) out.start_time += ":00";
  if (typeof out.distance_km === "number") out.distance_km = Math.round((out.distance_km + Number.EPSILON) * 100) / 100;
  return out;
}

export interface EventFilter {
  past?: boolean;
  series?: string;
  /** Only events after this day. */
  after?: string;
  on?: string;
  ids?: readonly string[];
  slugs?: readonly string[];
  newestFirst?: boolean;
  limit?: number;
}

/** Public. Without the long texts and the track. */
export async function listEvents(filter: EventFilter = {}): Promise<EventSummaryRow[]> {
  const rows = await all<Record<string, unknown>>(
    `SELECT ${SUMMARY} FROM events
     WHERE (?1 IS NULL OR is_past = ?1) AND (?2 IS NULL OR series_slug = ?2) AND (?3 IS NULL OR event_date > ?3)
       AND (?4 IS NULL OR event_date = ?4) AND (?5 IS NULL OR id IN (SELECT value FROM json_each(?5)))
       AND (?6 IS NULL OR slug IN (SELECT value FROM json_each(?6)))
     ORDER BY event_date ${filter.newestFirst ? "DESC" : "ASC"}, created_at, id LIMIT ?7`,
    [
      filter.past === undefined ? null : Number(filter.past),
      filter.series ?? null,
      filter.after ?? null,
      filter.on ?? null,
      filter.ids ? list(filter.ids) : null,
      filter.slugs ? list(filter.slugs) : null,
      filter.limit ?? -1,
    ],
  );
  return rows.map((row) => asEvent<EventSummaryRow>(row));
}

/** Public. One event with everything. */
export async function getEvent(key: { id: string } | { slug: string }): Promise<EventRow | null> {
  const [column, value] = "id" in key ? ["id", key.id] : ["slug", key.slug];
  const row = await first<Record<string, unknown>>(`SELECT * FROM events WHERE ${column} = ?1`, [value]);
  return row && asEvent<EventRow>(row);
}

/** With its first QR code: every event has one. */
export async function createEvent(as: Admin | Server, row: Record<string, unknown>): Promise<{ id: string; slug: string }> {
  onlyAdmin(as);
  const id = crypto.randomUUID();
  await batch(
    insert("events", ["id", ...WRITABLE], { ...tidy(row), id }),
    sql(`INSERT INTO event_checkin_tokens (event_id) VALUES (?1)`, [id]),
  );
  return { id, slug: String(row.slug) };
}

/** With a capacity in `row`, waiting members move into free places at once. */
export async function updateEvent(
  as: Admin | Server,
  id: string,
  row: Record<string, unknown>,
  now?: Date,
): Promise<{ found: boolean; promoted: number }> {
  onlyAdmin(as);
  const [changed, moved = []] = await batch(
    update("events", WRITABLE, id, tidy(row), "WHERE id = ?1 RETURNING id"),
    ...(row.capacity === undefined ? [] : [moveUp(id, now)]),
  );
  return { found: changed.length > 0, promoted: moved.length };
}

export async function deleteEvent(as: Admin | Server, id: string): Promise<boolean> {
  onlyAdmin(as);
  const [gone] = await batch(sql(`DELETE FROM events WHERE id = ?1 RETURNING id`, [id]));
  return gone.length > 0;
}

/** Copies columns of one week to the upcoming weeks after it. */
export async function copyToFollowingWeeks(as: Admin | Server, id: string, columns: readonly string[]): Promise<{ id: string; slug: string }[]> {
  onlyAdmin(as);
  const copied = COPIED.filter((column) => column !== "series_slug" && columns.includes(column));
  if (!copied.length) return [];
  const [changed] = await batch(
    sql(
      `UPDATE events SET ${copied.map((column) => `${column} = s.${column}`).join(", ")}
       FROM (SELECT * FROM events WHERE id = ?1) s
       WHERE events.series_slug = s.series_slug AND events.is_past = 0 AND events.event_date > s.event_date
       RETURNING events.id, events.slug`,
      [id],
    ),
  );
  return changed as unknown as { id: string; slug: string }[];
}

/**
 * Marks events as over and keeps six dates of every weekly series open. A new
 * week is a copy of the latest one, a week later, with its own QR code. Safe
 * to run twice, also at the same time: a slug exists once.
 */
export async function maintainEvents(as: Admin | Server, now?: Date): Promise<{ over: number; opened: string[] }> {
  onlyAdmin(as);
  const today = berlinDay(now);
  const [over, latest] = await batch(
    sql(`UPDATE events SET is_past = 1 WHERE is_past = 0 AND ?1 > coalesce(end_date, event_date) RETURNING id`, [today]),
    sql(
      `SELECT e.id, e.series_slug, e.event_date, e.end_date, e.recurrence,
         (SELECT count(*) FROM events u WHERE u.series_slug = e.series_slug AND u.is_past = 0) AS upcoming
       FROM events e WHERE e.id = (SELECT l.id FROM events l WHERE l.series_slug = e.series_slug ORDER BY l.event_date DESC, l.created_at DESC, l.id LIMIT 1)`,
    ),
  );
  const opened: string[] = [];
  for (const last of latest as unknown as (Pick<EventRow, "id" | "event_date" | "end_date" | "recurrence"> & { series_slug: string; upcoming: number })[]) {
    if (last.recurrence !== "weekly") continue;
    const statements: D1PreparedStatement[] = [];
    let open = last.upcoming;
    for (let weeks = 1; open < OPEN_WEEKS; weeks++) {
      const day = addDays(last.event_date, 7 * weeks);
      const end = last.end_date && addDays(last.end_date, 7 * weeks);
      const past = today > (end ?? day);
      const values: Value[] = [last.id, crypto.randomUUID(), `${[...last.series_slug].slice(0, 150).join("")}-${day.replaceAll("-", "")}`, day, end, Number(past)];
      statements.push(
        sql(
          `INSERT INTO events (id, slug, event_date, end_date, is_past, ${COPIED.join(", ")})
           SELECT ?2, ?3, ?4, ?5, ?6, ${COPIED.join(", ")} FROM events WHERE id = ?1
           ON CONFLICT (slug) DO NOTHING RETURNING slug`,
          values,
        ),
        sql(`INSERT INTO event_checkin_tokens (event_id) SELECT id FROM events WHERE id = ?2 AND ?1 IS NOT NULL`, values),
      );
      // A series revived after a long break: weeks already over don't count.
      if (!past) open++;
    }
    for (let i = 0; i < statements.length; i += 40) {
      opened.push(...(await batch(...statements.slice(i, i + 40))).flat().map((row) => String(row.slug)));
    }
  }
  return { over: over.length, opened };
}

export interface CheckinTokenRow {
  id: string;
  token: string;
  is_active: boolean;
  created_at: string;
}

/** Admins only: whoever has the code can check in. */
export async function checkinTokens(as: Admin | Server, eventId: string): Promise<CheckinTokenRow[]> {
  onlyAdmin(as);
  const rows = await all<Record<string, unknown>>(
    `SELECT id, token, is_active, created_at FROM event_checkin_tokens WHERE event_id = ?1 ORDER BY created_at DESC, id`,
    [eventId],
  );
  return rows.map((row) => decode<CheckinTokenRow>(row, { flags: ["is_active"] }));
}

export async function addCheckinToken(as: Admin | Server, eventId: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`INSERT INTO event_checkin_tokens (event_id) VALUES (?1)`, [eventId]));
}

export async function setCheckinTokenActive(as: Admin | Server, tokenId: string, active: boolean): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`UPDATE event_checkin_tokens SET is_active = ?2 WHERE id = ?1`, [tokenId, Number(active)]));
}

// ---------------------------------------------------------------------------
// People of an event
// ---------------------------------------------------------------------------

export interface PersonRow {
  id: string;
  first_name: string;
  last_name: string;
  avatar_url: string | null;
}
const PERSON = `json_object('id', p.id, 'first_name', p.first_name, 'last_name', p.last_name, 'avatar_url', p.avatar_url) AS profiles`;

export interface EventRegistrationRow {
  profile_id: string;
  created_at: string;
  status: "confirmed" | "waitlisted";
  added_by: string | null;
  via_strava: boolean;
  profiles: PersonRow;
}
export interface EventAttendanceRow {
  profile_id: string;
  checked_in_at: string;
  checked_in_by: string | null;
  profiles: PersonRow;
}

export async function eventPeople(
  as: Admin | Server,
  eventId: string,
): Promise<{ registrations: EventRegistrationRow[]; attendance: EventAttendanceRow[] }> {
  onlyAdmin(as);
  const [registrations, attendance] = await batch(
    sql(
      `SELECT r.profile_id, r.created_at, r.status, r.added_by, r.via_strava, ${PERSON}
       FROM event_registrations r JOIN profiles p ON p.id = r.profile_id WHERE r.event_id = ?1 ORDER BY r.created_at, r.id`,
      [eventId],
    ),
    sql(
      `SELECT a.profile_id, a.checked_in_at, a.checked_in_by, ${PERSON}
       FROM event_attendance a JOIN profiles p ON p.id = a.profile_id WHERE a.event_id = ?1 ORDER BY a.checked_in_at, a.id`,
      [eventId],
    ),
  );
  return {
    registrations: registrations.map((row) => decode(row, { flags: ["via_strava"], json: ["profiles"] })),
    attendance: attendance.map((row) => decode(row, { json: ["profiles"] })),
  };
}

export interface RecentCheckin {
  checked_in_at: string;
  profiles: PersonRow;
  events: { title: string };
}

export async function recentCheckins(as: Admin, limit = 10): Promise<RecentCheckin[]> {
  onlyAdmin(as);
  const rows = await all<Record<string, unknown>>(
    `SELECT a.checked_in_at, ${PERSON}, json_object('title', e.title) AS events
     FROM event_attendance a JOIN profiles p ON p.id = a.profile_id JOIN events e ON e.id = a.event_id
     ORDER BY a.checked_in_at DESC, a.id LIMIT ?1`,
    [limit],
  );
  return rows.map((row) => decode(row, { json: ["profiles", "events"] }));
}

// ---------------------------------------------------------------------------
// Mails about an event
// ---------------------------------------------------------------------------

/** Confirmed members of these events who haven't had the mail yet. */
export async function dueEventMails(
  as: Admin | Server,
  kind: "promotion" | "reminder",
  eventIds: readonly string[],
): Promise<{ id: string; event_id: string; profile_id: string }[]> {
  onlyAdmin(as);
  const due = kind === "promotion" ? "promoted_at IS NOT NULL AND promotion_notified_at IS NULL" : "reminder_sent_at IS NULL";
  return all(
    `SELECT id, event_id, profile_id FROM event_registrations
     WHERE event_id IN (SELECT value FROM json_each(?1)) AND status = 'confirmed' AND ${due} ORDER BY created_at, id`,
    [list(eventIds)],
  );
}

/** Notes that the mail went out, once. */
export async function markEventMails(as: Admin | Server, kind: "promotion" | "reminder", registrationIds: readonly string[]): Promise<void> {
  onlyAdmin(as);
  const column = kind === "promotion" ? "promotion_notified_at" : "reminder_sent_at";
  await batch(
    sql(`UPDATE event_registrations SET ${column} = ${NOW} WHERE id IN (SELECT value FROM json_each(?1)) AND ${column} IS NULL`, [
      list(registrationIds),
    ]),
  );
}

export interface EventMessageRow {
  id: string;
  kind: "reminder" | "message" | "waitlist_promoted";
  subject: string;
  body: string;
  audience: string | null;
  recipients: number;
  sent_by: string | null;
  created_at: string;
}

export async function logEventMessage(
  as: Admin | Server,
  row: Omit<EventMessageRow, "id" | "created_at"> & { event_id: string },
): Promise<void> {
  onlyAdmin(as);
  await batch(
    sql(
      `INSERT INTO event_messages (event_id, kind, subject, body, audience, recipients, sent_by)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT id FROM "user" WHERE id = ?7))`,
      [row.event_id, row.kind, row.subject, row.body, row.audience, row.recipients, as.id ?? row.sent_by],
    ),
  );
}

export async function eventMessages(as: Admin | Server, eventId: string, limit = 20): Promise<EventMessageRow[]> {
  onlyAdmin(as);
  return all(
    `SELECT id, kind, subject, body, audience, recipients, sent_by, created_at FROM event_messages
     WHERE event_id = ?1 ORDER BY created_at DESC, id LIMIT ?2`,
    [eventId, limit],
  );
}
