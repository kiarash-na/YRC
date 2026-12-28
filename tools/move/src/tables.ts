/**
 * Every table and column of the old database, and what becomes of each value.
 * The order is the order of loading: a row comes after the rows it points to.
 * A table or column that isn't here stops the program.
 */
export type Value = string | number | null;
export type Row = Record<string, Value>;

export type Kind = "id" | "text" | "int" | "number" | "flag" | "time" | "day" | "clock" | "json" | "list";

/** How Supabase names the types in its description of the tables. */
export const FORMATS: Record<Kind, readonly string[]> = {
  id: ["uuid"],
  text: ["text"],
  // The old names, and the ones PostgREST uses since 14.8.
  int: ["integer", "bigint", "int32", "int64"],
  number: ["numeric"],
  flag: ["boolean"],
  time: ["timestamp with time zone"],
  day: ["date"],
  clock: ["time without time zone"],
  json: ["jsonb"],
  list: ["text[]"],
};

export interface Table {
  name: string;
  key: readonly string[];
  /** The key is an address: answers show a fingerprint instead. */
  secretKey?: true;
  columns: Record<string, Kind>;
  /** Column → table it points to. */
  refs: Record<string, string>;
}

const table = (name: string, key: string, columns: Record<string, Kind>, refs: Record<string, string> = {}, secretKey?: true): Table => ({
  name,
  key: key.split(","),
  columns,
  refs,
  ...(secretKey && { secretKey }),
});

export const TABLES: readonly Table[] = [
  table(
    "profiles",
    "id",
    {
      id: "id", strava_athlete_id: "int", first_name: "text", last_name: "text", avatar_url: "text", city: "text", country: "text",
      created_at: "time", updated_at: "time", leaderboard_opt_out: "flag",
    },
    { id: "user" },
  ),
  table("score_actions", "key", { key: "text", points: "int", description: "text", is_active: "flag", updated_at: "time" }),
  table("admins", "id", { id: "id", email: "text", strava_athlete_id: "int", created_at: "time" }),
  table("events", "id", {
    id: "id", slug: "text", title: "text", excerpt: "text", cover: "text", event_date: "day", end_date: "day", location: "text", city: "text",
    category: "text", registration_url: "text", body: "text", created_at: "time", updated_at: "time", is_past: "flag", recurrence: "text",
    start_time: "clock", duration_minutes: "int", meeting_point: "text", finish_point: "text", distance_km: "number", elevation_gain_m: "int",
    route_notes: "text", what_to_bring: "text", coach_tips: "text", route_gpx_path: "text", route_line: "json", overview: "text",
    gallery: "json", series_slug: "text", capacity: "int",
  }),
  table("event_checkin_tokens", "id", { id: "id", event_id: "id", token: "id", is_active: "flag", created_at: "time" }, { event_id: "events" }),
  table(
    "event_registrations",
    "id",
    {
      id: "id", event_id: "id", profile_id: "id", created_at: "time", status: "text", added_by: "id", promoted_at: "time",
      promotion_notified_at: "time", reminder_sent_at: "time", via_strava: "flag",
    },
    { event_id: "events", profile_id: "profiles", added_by: "user" },
  ),
  table(
    "event_attendance",
    "id",
    { id: "id", event_id: "id", profile_id: "id", checked_in_at: "time", checked_in_by: "id" },
    { event_id: "events", profile_id: "profiles", checked_in_by: "user" },
  ),
  table(
    "event_messages",
    "id",
    { id: "id", event_id: "id", kind: "text", subject: "text", body: "text", audience: "text", recipients: "int", sent_by: "id", created_at: "time" },
    { event_id: "events", sent_by: "user" },
  ),
  table("event_rsvps", "id", { id: "id", event_id: "id", email: "text", first_name: "text", newsletter_opt_in: "flag", created_at: "time" }, { event_id: "events" }),
  table(
    "score_entries",
    "id",
    { id: "id", profile_id: "id", action_key: "text", points: "int", event_id: "id", created_at: "time", note: "text", created_by: "id" },
    { profile_id: "profiles", action_key: "score_actions", event_id: "events", created_by: "user" },
  ),
  table(
    "posts",
    "id",
    {
      id: "id", slug: "text", title: "text", excerpt: "text", cover: "text", date: "day", author: "text", tags: "list", highlights: "list",
      body: "text", created_at: "time", updated_at: "time", status: "text", event_id: "id",
    },
    { event_id: "events" },
  ),
  table("content_blocks", "key", { key: "text", items: "json", updated_at: "time" }),
  table("site_media", "key", { key: "text", items: "json", updated_at: "time", updated_by: "id" }, { updated_by: "user" }),
  table("newsletter_subscribers", "id", { id: "id", email: "text", first_name: "text", source: "text", created_at: "time" }),
  table("mail_settings", "inbox", { inbox: "text", notify_email: "text", updated_at: "time", updated_by: "id", signature: "text" }, { updated_by: "user" }, true),
  table("mail_notifications", "email_id", { email_id: "text", inbox: "text", created_at: "time" }),
  table(
    "studio_designs",
    "id",
    {
      id: "id", template: "text", format: "text", title: "text", spec: "json", image_path: "text", event_id: "id", caption: "text",
      instagram_media_id: "text", posted_at: "time", created_at: "time", created_by: "id",
    },
    { event_id: "events", created_by: "user" },
  ),
  table(
    "instagram_connection",
    "id",
    {
      id: "flag", ig_user_id: "text", username: "text", access_token: "text", token_expires_at: "time", connected_at: "time",
      connected_by: "id", refreshed_at: "time",
    },
    { connected_by: "user" },
  ),
  // Strava's keys come before consent and joins: without keys a check would delete the consent.
  table(
    "strava_tokens",
    "profile_id",
    { profile_id: "id", access_token: "text", refresh_token: "text", expires_at: "time", scope: "text", updated_at: "time" },
    { profile_id: "profiles" },
  ),
  table("strava_join_sync", "profile_id", { profile_id: "id", enabled_at: "time", checked_at: "time", error: "text" }, { profile_id: "profiles" }),
  table("strava_event_joins", "profile_id,event_id", { profile_id: "id", event_id: "id", seen_at: "time" }, { profile_id: "profiles", event_id: "events" }),
];

/** Kept in the archive, never loaded or compared: our migration makes this row itself, and it holds only a lock. */
export const SWEEP_STATE: Table = table("strava_join_sync_state", "id", {
  id: "flag", running_until: "time", last_run_at: "time", last_checked: "int", last_changes: "int", last_error: "text", read_usage: "text",
  read_usage_at: "time",
});

export const OLD_TABLES: readonly Table[] = [...TABLES, SWEEP_STATE];
export const OLD_VIEWS: readonly string[] = ["profile_scores", "community_score_total", "event_attendance_counts", "event_participant_counts"];

/** The logins of the old side as rows of our `user` table. */
export const USER: Table = table("user", "id", {
  id: "id", name: "text", email: "text", emailVerified: "int", image: "text", createdAt: "text", updatedAt: "text", created_at: "time",
  email_confirmed_at: "time", last_sign_in_at: "time", banned_until: "time", email_verify_sent_at: "json",
});

/** One row per profile with an athlete number. Made from `profiles`, never from the logins. */
export const ACCOUNT: Table = table("account", "userId", {
  id: "id", accountId: "text", providerId: "text", userId: "id", createdAt: "text", updatedAt: "text",
});

export const LOAD_ORDER: readonly Table[] = [USER, ...TABLES];

/** What `empty` empties, children first. Never the migrations, the switches or the row of the sweep. */
export const EMPTY_ORDER: readonly string[] = [
  "mail_outbox", "rateLimit", "verification", "session", "account", ...[...LOAD_ORDER].reverse().map((t) => t.name),
];

/** Something the person running the program has to look at. The text never holds contents of the database. */
export class Stop extends Error {}

const wrong = (kind: string): never => {
  throw new Stop(`a value that is no ${kind}`);
};

/** UTC with six decimals. Refuses what would lose a decimal instead of rounding it. */
export function toTime(value: unknown): string {
  const match = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(?:Z|\+00(?::?00)?)$/.exec(String(value));
  if (!match || /[1-9]/.test((match[3] ?? "").slice(6))) return wrong("UTC time");
  return `${match[1]}T${match[2]}.${(match[3] ?? "").slice(0, 6).padEnd(6, "0")}Z`;
}
/** The form of Better Auth's own columns. */
const toShortTime = (value: unknown) => toTime(value).replace(/\d{3}Z$/, "Z");

export function convert(kind: Kind, value: unknown): Value {
  if (value === null || value === undefined) return null;
  switch (kind) {
    case "id":
      return typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value) ? value : wrong("id");
    case "text":
      return typeof value === "string" ? value : wrong("text");
    case "int":
      return Number.isSafeInteger(value) ? (value as number) : wrong("whole number");
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? value : wrong("number");
    case "flag":
      return typeof value === "boolean" ? Number(value) : wrong("yes or no");
    case "time":
      return toTime(value);
    case "day":
      return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) ? value : wrong("day");
    case "clock":
      return typeof value === "string" && /^\d\d:\d\d:\d\d$/.test(value) ? value : wrong("clock time");
    case "json":
      return JSON.stringify(value);
    case "list":
      return Array.isArray(value) && value.every((item) => typeof item === "string") ? JSON.stringify(value) : wrong("list of texts");
  }
}

export const keyOf = (table: Table, row: Row): string => table.key.map((column) => row[column]).join("/");

export function toRow(table: Table, old: Record<string, unknown>): Row {
  const unknown = Object.keys(old).filter((column) => !(column in table.columns));
  const missing = Object.keys(table.columns).filter((column) => !(column in old));
  if (unknown.length || missing.length) throw new Stop(`${table.name}: columns we don't know (${unknown}) or that are missing (${missing})`);
  const row: Row = {};
  for (const [column, kind] of Object.entries(table.columns)) {
    try {
      row[column] = convert(kind, old[column]);
    } catch (error) {
      if (error instanceof Stop) throw new Stop(`${table.name}.${column}: ${error.message}`);
      throw error;
    }
  }
  return row;
}

export interface OldLogin {
  id: string;
  email?: string | null;
  created_at: string;
  updated_at?: string | null;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  banned_until?: string | null;
  app_metadata?: { email_verify_sent_at?: unknown } | null;
  deleted_at?: string | null;
  is_anonymous?: boolean | null;
  phone?: string | null;
  factors?: unknown[] | null;
}

export function toUser(login: OldLogin): Row {
  const id = convert("id", login.id) as string;
  const time = (value: unknown) => (value ? toTime(value) : null);
  try {
    return {
      id,
      name: "",
      // The new side looks addresses up in small letters.
      // None: `load` then names the login, and reading the old side goes on.
      email: login.email ? login.email.toLowerCase() : null,
      emailVerified: login.email_confirmed_at ? 1 : 0,
      image: null,
      createdAt: toShortTime(login.created_at),
      updatedAt: toShortTime(login.updated_at ?? login.created_at),
      created_at: toTime(login.created_at),
      email_confirmed_at: time(login.email_confirmed_at),
      last_sign_in_at: time(login.last_sign_in_at),
      banned_until: time(login.banned_until),
      email_verify_sent_at: convert("json", login.app_metadata?.email_verify_sent_at),
    };
  } catch (error) {
    if (error instanceof Stop) throw new Stop(`user ${id}: ${error.message}`);
    throw error;
  }
}

export const toAccounts = (profiles: readonly Row[]): Row[] =>
  profiles
    .filter((profile) => profile.strava_athlete_id !== null)
    .map((profile) => ({
      id: profile.id,
      accountId: String(profile.strava_athlete_id),
      providerId: "strava",
      userId: profile.id,
      createdAt: toShortTime(profile.created_at),
      updatedAt: toShortTime(profile.created_at),
    }));

/** Objects are equal whatever the order of their names. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, canonical(item)]));
  return value;
}

function same(kind: Kind, a: Value, b: Value): boolean {
  if (a === b) return true;
  if (kind !== "json" || typeof a !== "string" || typeof b !== "string") return false;
  try {
    return JSON.stringify(canonical(JSON.parse(a))) === JSON.stringify(canonical(JSON.parse(b)));
  } catch {
    return false;
  }
}

/** The names of the columns that differ. */
export const differing = (table: Table, a: Row, b: Row): string[] =>
  Object.entries(table.columns).filter(([column, kind]) => !same(kind, a[column] ?? null, b[column] ?? null)).map(([column]) => column);
