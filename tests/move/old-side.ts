import { createServer, type Server } from "node:http";

import { OLD_TABLES, OLD_VIEWS } from "../../tools/move/src/tables";

/** The names of the types as the old side writes them. By hand, so a wrong list in the program shows. */
const NAMES: Record<string, string> = {
  id: "uuid", text: "text", number: "numeric", flag: "boolean", time: "timestamp with time zone",
  day: "date", clock: "time without time zone", json: "jsonb", list: "text[]",
};

/**
 * A stand-in for the old side: answers like Supabase's three interfaces, from
 * invented rows, and can be told to misbehave.
 */
export type OldRow = Record<string, unknown>;

export class OldSide {
  tables: Record<string, OldRow[]> = Object.fromEntries(OLD_TABLES.map((table) => [table.name, []]));
  logins: OldRow[] = [];
  files: Record<string, string> = {};
  extraColumns: Record<string, Record<string, string>> = {};
  /** Every call: method and path with its question. */
  calls: string[] = [];
  /** Which calls (counted from 0) break in the middle of the answer. */
  breaks = new Set<number>();
  /** Which calls get a passing 401. */
  refuses = new Set<number>();
  /** Runs before a call is answered, for changes in the middle of reading. */
  before: (path: string) => void = () => {};
  /** Whole numbers: PostgREST before 14.8 said "integer" and "bigint". */
  oldNames = false;
  buckets = ["event-routes", "an-unused-one"];
  maxRows = 1000;
  key = "invented-key-of-the-old-side";
  url = "";
  #server: Server;

  constructor() {
    this.#server = createServer((request, response) => {
      const address = new URL(request.url!, "http://127.0.0.1");
      const number = this.calls.push(`${request.method} ${request.url}`) - 1;
      let body = "";
      request.on("data", (part) => (body += part));
      request.on("end", () => {
        this.before(address.pathname);
        const send = (status: number, content: string, headers: Record<string, string> = {}) => {
          const bytes = Buffer.from(content);
          response.writeHead(status, { "content-type": "application/json", "content-length": String(bytes.length), ...headers });
          if (this.breaks.has(number)) {
            response.write(bytes.subarray(0, Math.floor(bytes.length / 2)));
            setTimeout(() => response.destroy(), 5);
          } else response.end(bytes);
        };
        if (request.headers.apikey !== this.key || this.refuses.has(number)) return send(401, "{}");
        this.#answer(request.method!, address, body, String(request.headers.prefer ?? ""), send);
      });
    });
  }

  async start() {
    await new Promise<void>((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.#server.address() as { port: number }).port}`;
  }
  stop() {
    this.#server.closeAllConnections();
    this.#server.close();
  }

  #answer(method: string, address: URL, body: string, prefer: string, send: (status: number, content: string, headers?: Record<string, string>) => void) {
    const { pathname: path, searchParams: ask } = address;
    if (path === "/rest/v1/") return send(200, JSON.stringify({ definitions: this.#definitions() }));
    if (path === "/auth/v1/admin/users") {
      const [page, size] = [Number(ask.get("page")), Math.min(Number(ask.get("per_page")), this.maxRows)];
      return send(200, JSON.stringify({ users: this.logins.slice((page - 1) * size, page * size), aud: "authenticated" }), {
        "x-total-count": String(this.logins.length),
      });
    }
    if (path === "/storage/v1/bucket") return send(200, JSON.stringify(this.buckets.map((name) => ({ id: name, name }))));
    if (method === "POST" && path === "/storage/v1/object/list/event-routes") {
      const { prefix, limit, offset } = JSON.parse(body);
      const start = prefix ? `${prefix}/` : "";
      const names = [...new Set(Object.keys(this.files).filter((file) => file.startsWith(start)).map((file) => file.slice(start.length)))];
      const entries = [...new Set(names.map((name) => name.split("/")[0]))].sort().map((name) =>
        names.includes(name) ? { name, id: "x", metadata: { mimetype: "application/gpx+xml" } } : { name, id: null, metadata: null },
      );
      return send(200, JSON.stringify(entries.slice(offset, offset + limit)));
    }
    if (path.startsWith("/storage/v1/object/event-routes/")) {
      const file = this.files[decodeURIComponent(path.slice("/storage/v1/object/event-routes/".length))];
      return file === undefined ? send(404, "{}") : send(200, file, { "content-type": "application/gpx+xml" });
    }
    const table = OLD_TABLES.find((entry) => path === `/rest/v1/${entry.name}`);
    if (!table) return send(404, "{}");
    let rows = [...this.tables[table.name]];
    const compare = (a: OldRow, b: OldRow) => {
      for (const column of table.key) if (a[column] !== b[column]) return String(a[column]) < String(b[column]) ? -1 : 1;
      return 0;
    };
    rows.sort(compare);
    const both = /^\((\w+)\.gt\.([^,]+),and\(\1\.eq\.\2,(\w+)\.gt\.([^)]+)\)\)$/.exec(ask.get("or") ?? "");
    if (both) rows = rows.filter((row) => compare(row, { [both[1]]: both[2], [both[3]]: both[4] }) > 0);
    for (const column of table.key) {
      const least = ask.get(column);
      if (least) rows = rows.filter((row) => String(row[column]) > least.replace(/^gt\./, ""));
    }
    const total = rows.length;
    rows = rows.slice(0, Math.min(Number(ask.get("limit")), this.maxRows));
    send(200, JSON.stringify(rows), prefer.includes("count=exact") ? { "content-range": `0-0/${total}` } : {});
  }

  #int(column: string) {
    const big = column === "strava_athlete_id";
    return this.oldNames ? (big ? "bigint" : "integer") : big ? "int64" : "int32";
  }

  #definitions() {
    const definitions: Record<string, unknown> = Object.fromEntries(OLD_VIEWS.map((name) => [name, { properties: { total: { format: "bigint" } } }]));
    for (const table of OLD_TABLES)
      definitions[table.name] = {
        properties: Object.fromEntries(Object.entries({
          ...Object.fromEntries(Object.entries(table.columns).map(([column, kind]) => [column, NAMES[kind] ?? this.#int(column)])),
          ...this.extraColumns[table.name],
        }).map(([column, format]) => [column, { format }])),
      };
    for (const [name, columns] of Object.entries(this.extraColumns))
      definitions[name] ??= { properties: Object.fromEntries(Object.entries(columns).map(([column, format]) => [column, { format }])) };
    return definitions;
  }
}

const id = (kind: number, n: number) => `00000000-0000-4000-8${String(kind).padStart(3, "0")}-${String(n).padStart(12, "0")}`;
export const ids = { member: (n: number) => id(1, n), event: (n: number) => id(2, n), row: (kind: number, n: number) => id(kind, n) };

/** The way Postgres writes a time: no zeros at the end. */
const at = (seconds: number, micros = 0) => {
  const text = new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString().slice(0, 19);
  const rest = String(micros).padStart(6, "0").replace(/0+$/, "");
  return `${text}${rest && `.${rest}`}+00:00`;
};

/** More than 1,000 rows, umlauts, emoji, empty values, microseconds and one very long text. */
export function fill(side: OldSide, members = 1203) {
  const names = ["Änne", "Jürgen 🏃‍♀️", "Łucja", "O'Neil \"Q\"", "さくら", "", "Юлия"];
  const t = side.tables;
  for (let n = 1; n <= members; n++) {
    const only = n % 3 === 0; // Strava only, on its invented address
    const linked = only || n % 5 === 0;
    side.logins.push({
      id: ids.member(n),
      email: only ? `strava-${880000 + n}@strava.yasrise.run` : `member${n}@example.test`,
      created_at: at(n, n * 7).replace("+00:00", "Z"),
      updated_at: at(n + 60, n).replace("+00:00", "Z"),
      ...(n % 11 !== 0 && { email_confirmed_at: at(n + 30, n * 3).replace("+00:00", "Z") }),
      ...(n % 11 !== 0 && { last_sign_in_at: at(n + 90, n * 5).replace("+00:00", "Z") }),
      ...(n === 7 && { banned_until: "2125-01-01T00:00:00Z" }),
      app_metadata: { provider: "email", ...(n === 5 && { email_verify_sent_at: ["2026-05-01T10:00:00.000Z"] }) },
      user_metadata: only ? { strava_athlete_id: 1 } : {}, // wrong on purpose: only `profiles` counts
    });
    t.profiles.push({
      id: ids.member(n), strava_athlete_id: linked ? 880000 + n : null, first_name: names[n % 7], last_name: n % 7 === 5 ? "" : "Muster", avatar_url: null,
      city: n % 2 ? "Köln" : null, country: null, created_at: at(n, n * 7), updated_at: at(n + 5, 120000), leaderboard_opt_out: n % 13 === 0,
    });
    if (linked) t.strava_tokens.push({
      profile_id: ids.member(n), access_token: `a${n}`, refresh_token: `r${n}`, expires_at: at(9e6), scope: n % 2 ? "read" : null, updated_at: at(n, 1),
    });
  }
  t.score_actions.push(
    { key: "event_attendance", points: 10, description: "Ü", is_active: true, updated_at: at(1) },
    { key: "strava_connect", points: 1, description: "", is_active: true, updated_at: at(1) },
    { key: "admin_adjustment", points: 0, description: "", is_active: false, updated_at: at(1) },
  );
  t.admins.push(
    { id: ids.row(3, 1), email: "admin@example.test", strava_athlete_id: null, created_at: at(1) },
    { id: ids.row(3, 2), email: "admin2@example.test", strava_athlete_id: 880003, created_at: at(2, 999999) },
  );
  for (let n = 1; n <= 12; n++) {
    const weekly = n > 6;
    t.events.push({
      id: ids.event(n), slug: weekly ? `weekly-202701${String(n).padStart(2, "0")}` : `event-${n}`, title: `Event ${n} 🎉`, excerpt: "x", cover: "/YRC/x.jpg",
      event_date: `2027-01-${String(n).padStart(2, "0")}`, end_date: n === 2 ? "2027-01-04" : null, location: "Park", city: "Köln", category: "training",
      registration_url: null, body: n === 1 ? "Länge ".repeat(20_000) : "", created_at: at(n), updated_at: at(n, 5), is_past: n < 3,
      recurrence: weekly ? "weekly" : null, start_time: n % 2 ? "18:30:00" : null, duration_minutes: null, meeting_point: null, finish_point: null,
      distance_km: n % 2 ? 6.5 : 7, elevation_gain_m: 0, route_notes: null, what_to_bring: null, coach_tips: null,
      route_gpx_path: n === 3 ? "routes/a.gpx" : null, route_line: n === 3 ? [[11.123456, 48.1], [11.2, 48.25]] : null, overview: null,
      gallery: n === 4 ? [{ src: "/Ä.jpg", type: "image", alt: "" }] : [], series_slug: weekly ? "weekly" : null, capacity: n === 1 ? 100 : null,
    });
    t.event_checkin_tokens.push({ id: ids.row(4, n), event_id: ids.event(n), token: ids.row(5, n), is_active: n !== 2, created_at: at(n) });
  }
  let k = 0;
  for (let n = 1; n <= members; n++) for (const event of n % 2 ? [1, 2] : [1]) {
    k++;
    t.event_registrations.push({
      // Two in the same millisecond: only the microseconds say who was first.
      id: ids.row(6, 5000 - k), event_id: ids.event(event), profile_id: ids.member(n), created_at: at(Math.floor(k / 100), k * 10), status: event === 1 && n > 100 ? "waitlisted" : "confirmed",
      added_by: n === 50 ? ids.member(1) : null, promoted_at: null, promotion_notified_at: null, reminder_sent_at: n === 9 ? at(1, 1) : null, via_strava: n % 15 === 0,
    });
  }
  for (let n = 1; n <= 400; n++) {
    t.event_attendance.push({ id: ids.row(7, n), event_id: ids.event(2), profile_id: ids.member(n), checked_in_at: at(n, n), checked_in_by: n === 4 ? ids.member(1) : null });
    t.score_entries.push({ id: ids.row(8, n), profile_id: ids.member(n), action_key: "event_attendance", points: 10, event_id: ids.event(2), created_at: at(n, n), note: null, created_by: null });
  }
  t.score_entries.push(
    { id: ids.row(8, 900), profile_id: ids.member(1), action_key: "admin_adjustment", points: -3, event_id: null, created_at: at(1), note: "Größe", created_by: ids.member(1) },
    { id: ids.row(8, 901), profile_id: ids.member(1), action_key: "event_attendance", points: 10, event_id: null, created_at: at(1), note: null, created_by: null },
    { id: ids.row(8, 902), profile_id: ids.member(1), action_key: "event_attendance", points: 10, event_id: null, created_at: at(2), note: null, created_by: null },
  );
  t.event_messages.push({ id: ids.row(9, 1), event_id: ids.event(1), kind: "message", subject: "S", body: "B\n🎽", audience: null, recipients: 3, sent_by: null, created_at: at(1) });
  t.event_rsvps.push({ id: ids.row(10, 1), event_id: ids.event(1), email: "r@example.test", first_name: "", newsletter_opt_in: true, created_at: at(1) });
  t.posts.push({ id: ids.row(11, 1), slug: "p", title: "P", excerpt: "", cover: "", date: "2026-01-01", author: "", tags: ["a", "ü,b"], highlights: [], body: "x", created_at: at(1), updated_at: at(1), status: "draft", event_id: ids.event(1) });
  t.content_blocks.push({ key: "events.faqs", items: [{ question: "Ä?", answer: "B" }], updated_at: at(1) });
  t.site_media.push({ key: "home.hero", items: [{ src: "/a.jpg" }], updated_at: at(1), updated_by: ids.member(1) });
  t.newsletter_subscribers.push({ id: ids.row(12, 1), email: "n@example.test", first_name: "Ü", source: "rsvp", created_at: at(1) });
  t.mail_settings.push({ inbox: "box+a@example.test", notify_email: "b@example.test", updated_at: at(1), updated_by: null, signature: "Grüße" });
  t.mail_notifications.push({ email_id: "mail-1", inbox: "box@example.test", created_at: at(1) });
  t.studio_designs.push({ id: ids.row(13, 1), template: "t", format: "post", title: "", spec: { b: 1, a: { z: [1.5], y: null } }, image_path: "/x.png", event_id: null, caption: "", instagram_media_id: null, posted_at: null, created_at: at(1), created_by: null });
  t.instagram_connection.push({ id: true, ig_user_id: "1", username: "u", access_token: "k", token_expires_at: at(9e6), connected_at: at(1), connected_by: null, refreshed_at: null });
  for (const n of [3, 5, 6]) t.strava_join_sync.push({ profile_id: ids.member(n), enabled_at: at(n), checked_at: null, error: null });
  for (let n = 1; n <= 400; n++) for (const event of [3, 4, 5]) t.strava_event_joins.push({ profile_id: ids.member(n * 3), event_id: ids.event(event), seen_at: at(n, 3) });
  // The sweep of the old side was running at that moment.
  t.strava_join_sync_state.push({ id: true, running_until: "2099-01-01T00:00:00+00:00", last_run_at: at(1), last_checked: 3, last_changes: 0, last_error: null, read_usage: "1/200", read_usage_at: at(1) });
  side.files["routes/a.gpx"] = "<gpx>Ä</gpx>";
  for (let n = 0; n < 130; n++) side.files[`routes/more-${String(n).padStart(3, "0")}.gpx`] = `<gpx>${n}</gpx>`;
}
