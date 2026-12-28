import type { Miniflare } from "miniflare";
import { build, type Rolldown } from "vite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SERVER } from "@/db/access";
import { seatOf } from "@/db/members";
import { lockJoinSweep } from "@/db/strava";

import type { Env } from "../../tools/move/src/archive";
import { allowed, call } from "../../tools/move/src/supabase";
import { ACCOUNT, EMPTY_ORDER, OLD_TABLES, toTime, USER } from "../../tools/move/src/tables";
import { env as shared } from "../helpers/cloudflare-workers";
import { query, startWorker } from "../helpers/db";
import { fill, ids, OldSide } from "./old-side";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const TOKEN = "an-invented-token-with-more-than-32-letters";
const old = new OldSide();
let miniflare: Miniflare;
let env: Env;

/** The program as it is published, one file, running in the Workers runtime. */
async function program(): Promise<string> {
  const [result] = [await build({
    configFile: false,
    logLevel: "silent",
    build: { write: false, minify: false, lib: { entry: "tools/move/src/index.ts", formats: ["es"], fileName: "index" } },
  })].flat() as Rolldown.RolldownOutput[];
  return result.output[0].code;
}

beforeAll(async () => {
  fill(old);
  await old.start();
  const texts = { SUPABASE_URL: old.url, SUPABASE_SECRET_KEY: old.key, MOVE_TOKEN: TOKEN };
  miniflare = await startWorker(await program(), texts);
  env = { ...(shared as unknown as Env), ...texts };
});
afterAll(async () => {
  old.stop();
  await miniflare?.dispose();
});
beforeEach(() => {
  old.breaks.clear();
  old.before = () => {};
});

const ask = (command: string, order?: unknown, token = TOKEN, method = "POST") =>
  miniflare.dispatchFetch(`https://mover.example.test/${command}`, {
    method,
    headers: { "x-move-token": token },
    ...(order !== undefined && { body: JSON.stringify(order) }),
  });
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers of all commands
const run = async (command: string, order?: unknown): Promise<any> => (await ask(command, order)).json();

/** The usual order on the day: an archive, then a load of exactly that one. */
const archiveAndLoad = async () => run("load", { stamp: (await run("archive")).stamp });

const all = (table: { missing: unknown[]; different: unknown[]; extra: unknown[] }) => [table.missing.length, table.different.length, table.extra.length];

describe("who may run it, and what it may call", () => {
  it("answers 404 without the token, to other methods and to unknown commands", async () => {
    for (const response of [await ask("schema", undefined, "wrong"), await ask("schema", undefined, ""), await ask("schema", undefined, TOKEN, "GET"), await ask("nothing"), await ask("constructor"), await ask("")]) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe("Not found");
    }
    const { default: worker } = await import("../../tools/move/src/index");
    const short = await worker.fetch(new Request("https://x.test/schema", { method: "POST", headers: { "x-move-token": "short" } }), { ...env, MOVE_TOKEN: "short" });
    expect(short.status).toBe(404);
  });

  it("refuses every call that isn't on the list", async () => {
    const base = "https://old.example.test";
    const may = (method: string, path: string, from = base) => allowed(method, new URL(path, from), base);
    for (const path of ["/rest/v1/", "/rest/v1/profiles?select=*", "/auth/v1/admin/users?page=1", "/storage/v1/bucket", "/storage/v1/object/event-routes/routes/a.gpx"]) {
      expect(may("GET", path), path).toBe(true);
      for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "get"]) expect(may(method, path), `${method} ${path}`).toBe(false);
    }
    expect(may("POST", "/storage/v1/object/list/event-routes")).toBe(true);
    for (const path of ["/rest/v1/rpc/maintain_event_lifecycle", "/rest/v1/unknown", "/rest/v1/profiles/../rpc/x", "/rest/v1/%2e%2e/x", "/auth/v1/admin/users/1", "/auth/v1/token",
      "/storage/v1/bucket/event-routes", "/storage/v1/object/other/a", "/storage/v1/object/event-routes/", "/storage/v1/object/event-routes/%2e%2e%2fx", "/pg/query", "/"])
      expect(may("GET", path), path).toBe(false);
    for (const path of ["/storage/v1/object/list/other", "/storage/v1/object/event-routes/a", "/rest/v1/profiles", "/auth/v1/admin/users"]) expect(may("POST", path), path).toBe(false);
    expect(may("GET", "/rest/v1/profiles", "https://elsewhere.example.test")).toBe(false);
    expect(allowed("GET", new URL("https://api.supabase.com/rest/v1/"), "https://api.supabase.com")).toBe(false);
    expect(allowed("GET", new URL("http://old.example.test/rest/v1/"), "http://old.example.test")).toBe(false);
    const before = old.calls.length;
    await expect(call(env, "DELETE", "/rest/v1/profiles")).rejects.toThrow("refused: DELETE /rest/v1/profiles");
    await expect(call(env, "GET", "/rest/v1/rpc/x")).rejects.toThrow("refused");
    expect(old.calls).toHaveLength(before);
  });
});

describe("the list of tables", () => {
  it("has exactly the columns of our own tables", async () => {
    for (const table of [...OLD_TABLES, USER, ACCOUNT]) {
      const columns = (await query<{ name: string }>(`SELECT name FROM pragma_table_info('${table.name}')`)).map((column) => column.name);
      const others = table === ACCOUNT ? ["accessToken", "refreshToken", "idToken", "accessTokenExpiresAt", "refreshTokenExpiresAt", "scope", "password"] : [];
      expect(columns.filter((column) => !others.includes(column)).sort(), table.name).toEqual(Object.keys(table.columns).sort());
    }
    // What all migrations together made.
    const tables = await query<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`);
    expect(tables.map((table) => table.name).filter((name) => !EMPTY_ORDER.includes(name)).sort()).toEqual(["site_switches", "strava_join_sync_state"]);
  });

  it("keeps every decimal of a time, or stops", () => {
    expect(toTime("2026-01-01T10:00:00.1234+00:00")).toBe("2026-01-01T10:00:00.123400Z");
    expect(toTime("2026-01-01T10:00:00.123456000Z")).toBe("2026-01-01T10:00:00.123456Z");
    for (const value of ["2026-01-01T10:00:00.1234567Z", "2026-01-01T10:00:00+02:00", "infinity", ""]) expect(() => toTime(value)).toThrow("UTC time");
  });
});

describe("the rehearsal", () => {
  it("describes the old side, and stops at anything unknown", async () => {
    const answer = await run("schema");
    expect(answer.problems).toEqual([]);
    expect(answer.tables.event_registrations.rows).toBe(old.tables.event_registrations.length);
    expect(answer).toMatchObject({ logins: 1203, files: 131, buckets: ["an-unused-one", "event-routes"] });
    expect(answer.tables.profiles.columns.strava_athlete_id).toBe("int64");
    old.oldNames = true;
    expect((await run("schema")).problems).toEqual([]);
    old.oldNames = false;
    old.extraColumns = { profiles: { nickname: "text" }, surprise: { id: "uuid" }, events: { capacity: "text" } };
    expect((await run("schema")).problems).toEqual(expect.arrayContaining(["unknown column profiles.nickname", "unknown table surprise", "events.capacity is text, not integer or bigint or int32 or int64"]));
    expect(await run("archive")).toEqual({ stopped: expect.stringContaining("unknown table surprise") });
    old.extraColumns = {};
    expect(await run("load", { stamp: "2026" })).toEqual({ stopped: "there is no such archive" });
    expect(await run("load")).toEqual({ stopped: expect.stringContaining("say which archive") });
  });

  it("names logins it can't bring, without stopping at them", async () => {
    old.logins.push(
      { id: ids.member(2001), email: null, phone: "0", created_at: "2026-06-01T00:00:00Z", is_anonymous: true },
      { id: ids.member(2002), email: "gone@example.test", created_at: "2026-06-01T00:00:00Z", deleted_at: "2026-06-02T00:00:00Z", factors: [{}] },
    );
    expect((await run("schema")).logins_to_look_at).toEqual({
      without_address: [ids.member(2001)], deleted: [ids.member(2002)], anonymous: [ids.member(2001)], with_phone: [ids.member(2001)], with_factors: [ids.member(2002)],
    });
    expect(await archiveAndLoad()).toEqual({ stopped: expect.stringContaining(`user ${ids.member(2001)}: NOT NULL constraint failed: user.email`) });
    expect((await run("changes")).unchanged).toBe(true);
    old.logins.splice(-2);
    await run("empty");
  });

  it("reads the list of files again when it shifts, and tries a 401 again", async () => {
    let lists = 0;
    old.before = (path) => {
      if (path.startsWith("/storage/v1/object/list/") && ++lists === 3) old.files["routes/aaa.gpx"] = "x"; // everything after it moves on
    };
    old.refuses.add(old.calls.length);
    const paths = (await run("archive")).files.map((file: { path: string }) => file.path);
    expect(paths).toContain("routes/aaa.gpx");
    expect([paths.length, new Set(paths).size]).toEqual([132, 132]);
    delete old.files["routes/aaa.gpx"];
  });

  it("keeps everything, while the connection breaks and people sign up", async () => {
    old.maxRows = 700; // smaller pages than asked for
    const start = old.calls.length;
    for (const n of [0, 3, 9, 20, 21, 60]) old.breaks.add(start + n);
    let late = false;
    old.before = (path) => {
      // A new member with a registration, after the registrations were read.
      if (path !== "/rest/v1/events" || late) return;
      late = true;
      old.logins.unshift({ id: ids.member(1300), email: "late@example.test", created_at: "2026-06-01T00:00:00Z" });
      old.tables.profiles.push({ ...old.tables.profiles[0], id: ids.member(1300), strava_athlete_id: null });
      old.tables.event_registrations.push({ ...old.tables.event_registrations[0], id: ids.row(6, 9000), profile_id: ids.member(1300), created_at: "2026-06-01T00:00:00.5+00:00" });
    };
    const answer = await run("archive");
    expect(late).toBe(true);
    expect(answer.broken_references).toEqual([]);
    expect(answer.tables.user.rows).toBe(1204);
    expect(answer.tables.event_registrations).toEqual({ rows: old.tables.event_registrations.length - 1, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(answer.tables.strava_join_sync_state.rows).toBe(1);
    expect(answer.files).toHaveLength(131);
    expect(old.calls.filter((line) => !line.startsWith("GET ")).every((line) => line === "POST /storage/v1/object/list/event-routes")).toBe(true);
    old.maxRows = 1000;

    // What came later shows up, and a second archive holds it.
    expect((await run("changes")).tables).toEqual({ event_registrations: { added: [ids.row(6, 9000)], changed: [], removed: [] } });
    expect((await run("archive")).tables.event_registrations.rows).toBe(old.tables.event_registrations.length);
    expect(await run("changes")).toMatchObject({ unchanged: true, tables: {} });
  });

  it("loads with 0 missing, 0 different, 0 extra", async () => {
    const loaded = await archiveAndLoad();
    expect(loaded.stopped).toBeUndefined();
    expect(loaded.rows.account).toBe(old.tables.profiles.filter((row) => row.strava_athlete_id).length);
    const answer = await run("compare");
    for (const [name, table] of Object.entries(answer.tables)) expect(all(table as never), name).toEqual([0, 0, 0]);
    expect(all(answer.files)).toEqual([0, 0, 0]);
    expect(answer.equal).toBe(true);
    expect(answer.checks).toMatchObject({
      points: { old: 4017, new: 4017, members_that_differ: [] }, waitlists_that_differ: [], codes_of_another_event: 0, broken_references: [], foreign_keys: [],
    });
    expect(answer.checks.strava.accounts).toBe(answer.checks.strava.profiles_with_number);
    expect(await run("load", { stamp: answer.stamp })).toEqual({ stopped: expect.stringContaining("not empty") });
  });

  it("brings times, logins and Strava accounts as they were", async () => {
    const user = async (n: number) => (await query(`SELECT * FROM "user" WHERE id = ?`, ids.member(n)))[0];
    expect(await user(1)).toMatchObject({ email: "member1@example.test", emailVerified: 1, createdAt: "2026-01-01T00:00:01.000Z", created_at: "2026-01-01T00:00:01.000007Z", email_confirmed_at: "2026-01-01T00:00:31.000003Z" });
    expect(await user(11)).toMatchObject({ emailVerified: 0, email_confirmed_at: null, last_sign_in_at: null });
    expect(await user(7)).toMatchObject({ banned_until: "2125-01-01T00:00:00.000000Z" });
    expect(await user(5)).toMatchObject({ email_verify_sent_at: `["2026-05-01T10:00:00.000Z"]` });
    // Strava only; a real address and Strava linked later; no Strava.
    const account = (n: number) => query(`SELECT "accountId", "accessToken" FROM "account" WHERE "userId" = ?`, ids.member(n));
    expect(await account(3)).toEqual([{ accountId: "880003", accessToken: null }]);
    expect(await account(5)).toEqual([{ accountId: "880005", accessToken: null }]);
    expect(await account(1)).toEqual([]);
    // The triggers changed nothing: every time is an old one.
    expect(await query(`SELECT count(*) AS n FROM profiles WHERE updated_at > '2026-02-01'`)).toEqual([{ n: 0 }]);
    // The admin seat with a number fits its member.
    expect(await seatOf(SERVER, ids.member(3))).toMatchObject({ email: "admin2@example.test" });
  });

  it("leaves our own row of the sweep alone, so the first sweep runs", async () => {
    expect(await query(`SELECT running_until, last_checked FROM strava_join_sync_state`)).toEqual([{ running_until: null, last_checked: 0 }]);
    expect(await lockJoinSweep(SERVER, 1000)).toBe(true);
  });
});

describe("faults", () => {
  it("finds each one", async () => {
    const one = (text: string, ...values: unknown[]) => query(text, ...values);
    await one(`DELETE FROM event_attendance WHERE id = ?`, ids.row(7, 9)); // missing
    await one(`DELETE FROM strava_event_joins WHERE profile_id = ? AND event_id = ?`, ids.member(3), ids.event(4));
    await one(`UPDATE event_registrations SET created_at = '2026-01-01T00:00:09.000001Z' WHERE id = ?`, ids.row(6, 5000 - 951)); // one place in the queue
    await one(`UPDATE events SET body = substr(body, 1, length(body) - 1) WHERE id = ?`, ids.event(1)); // the end of the long text
    await one(`UPDATE posts SET tags = '["a","u,b"]' WHERE id = ?`, ids.row(11, 1));
    await one(`UPDATE score_entries SET points = 11 WHERE id = ?`, ids.row(8, 2));
    await one(`UPDATE "user" SET email_confirmed_at = '2026-01-01T00:00:31.000004Z' WHERE id = ?`, ids.member(1)); // one microsecond
    await one(`UPDATE "account" SET "accountId" = '1' WHERE "userId" = ?`, ids.member(3));
    await one(`UPDATE event_checkin_tokens SET event_id = ? WHERE id = ?`, ids.event(5), ids.row(4, 4));
    await one(`UPDATE mail_settings SET signature = 'Gruesse'`);
    await one(`INSERT INTO content_blocks (key) VALUES ('extra')`);
    await one(`UPDATE studio_designs SET spec = '{"a":{"y":null,"z":[1.5]},"b":1}'`); // the same, in another order
    await env.FILES.put("routes/a.gpx", "<gpx>A</gpx>");
    await env.FILES.delete("routes/more-001.gpx");
    await env.FILES.put("routes/new.gpx", "x");

    const { equal, tables, files, checks } = await run("compare");
    expect(equal).toBe(false);
    expect(tables.event_attendance.missing).toEqual([ids.row(7, 9)]);
    expect(tables.strava_event_joins.missing).toEqual([`${ids.member(3)}/${ids.event(4)}`]);
    expect(tables.event_registrations.different).toEqual([{ id: ids.row(6, 4049), columns: ["created_at"] }]);
    expect(tables.events.different).toEqual([{ id: ids.event(1), columns: ["updated_at", "body"].sort().reverse() }].map((row) => ({ ...row, columns: expect.arrayContaining(["body"]) })));
    expect(tables.posts.different).toEqual([{ id: ids.row(11, 1), columns: expect.arrayContaining(["tags"]) }]);
    expect(tables.score_entries.different).toEqual([{ id: ids.row(8, 2), columns: ["points"] }]);
    expect(tables.user.different).toEqual([{ id: ids.member(1), columns: ["email_confirmed_at"] }]);
    expect(tables.account.different).toEqual([{ id: ids.member(3), columns: ["accountId"] }]);
    expect(tables.content_blocks.extra).toEqual(["extra"]);
    expect(all(tables.studio_designs)).toEqual([0, 0, 0]);
    expect(tables.mail_settings.different[0].id).toMatch(/^sha256:[0-9a-f]{16}$/);
    expect(files).toMatchObject({ missing: ["routes/more-001.gpx"], different: [{ id: "routes/a.gpx", columns: ["size", "sha256", "type"] }], extra: ["routes/new.gpx"] });
    expect(checks).toMatchObject({
      points: { old: 4017, new: 4018, members_that_differ: [ids.member(2)] }, waitlists_that_differ: [ids.event(1)], codes_of_another_event: 1,
      strava: { members_that_differ: [ids.member(3)] },
    });
    // Nothing of the contents in any answer.
    expect(JSON.stringify({ tables, files, checks })).not.toMatch(/example\.test|Grüße|Muster|Länge/);
  });

  it("finds a member without a Strava account, and a route without a file", async () => {
    await query(`DELETE FROM "account" WHERE "userId" = ?`, ids.member(5));
    await env.FILES.delete("routes/a.gpx");
    const { tables, checks } = await run("compare");
    expect(tables.account.missing).toEqual([ids.member(5)]);
    expect(checks.strava.members_that_differ).toEqual([ids.member(3), ids.member(5)]);
    expect(checks.broken_references).toEqual([`events.route_gpx_path of ${ids.event(3)}`]);
  });

  it("empties everything but the row of the sweep, the switches and the migrations, and loads again", async () => {
    await query(`INSERT INTO site_switches (key, is_on) VALUES ('mail', 0)`);
    await query(`INSERT INTO mail_outbox (kind, recipients, subject, message) VALUES ('login', '[]', 'x', '{}')`);
    await query(`CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT)`);
    await query(`INSERT INTO d1_migrations (name) VALUES ('0001_init.sql')`);
    const { rows } = await run("empty");
    expect(rows).toMatchObject({ mail_outbox: 1, content_blocks: 2 });
    for (const name of EMPTY_ORDER) expect(await query(`SELECT 1 FROM "${name}" LIMIT 1`), name).toEqual([]);
    for (const name of ["strava_join_sync_state", "site_switches", "d1_migrations"]) expect(await query(`SELECT 1 FROM ${name}`), name).toHaveLength(1);
    expect((await env.FILES.list()).objects).toEqual([]);
    expect((await archiveAndLoad()).stopped).toBeUndefined();
    expect((await run("compare")).equal).toBe(true);
  });

  it("changes names a late row also after a second archive", async () => {
    old.tables.content_blocks.push({ key: "late", items: [], updated_at: "2026-06-01T00:00:00+00:00" });
    const { stamp } = await run("archive");
    expect((await run("changes")).tables).toEqual({ content_blocks: { added: ["late"], changed: [], removed: [] } });
    expect((await run("changes", { stamp })).unchanged).toBe(true);
    old.tables.content_blocks.pop();
    await run("archive");
  });

  it("load and empty refuse while any switch is on", async () => {
    await query(`UPDATE site_switches SET is_on = 1 WHERE key = 'mail'`);
    for (const command of ["load", "empty"]) expect(await run(command, { stamp: "x" })).toEqual({ stopped: "switched on: mail. This command only runs while everything is off." });
    await query(`UPDATE site_switches SET is_on = 0 WHERE key = 'mail'`);
  });

  it("notices a damaged archive", async () => {
    const list = await env.ARCHIVE.list({ prefix: "manifests/" });
    const stamp = list.objects.at(-1)!.key.slice("manifests/".length, -".json".length);
    const key = `${stamp}/tables/profiles/0000.json`;
    const bytes = await (await env.ARCHIVE.get(key))!.text();
    await env.ARCHIVE.put(key, bytes.replace("Muster", "Mustar"));
    expect(await run("compare")).toEqual({ stopped: `the archive is damaged: ${key}` });
    await env.ARCHIVE.put(key, bytes);
    expect((await run("compare")).equal).toBe(true);
  });

  it("names the row a rule refuses, not its contents", async () => {
    const event = old.tables.events[4];
    event.category = "secret-party";
    await run("empty");
    expect(await archiveAndLoad()).toEqual({ stopped: `events ${ids.event(5)}: CHECK constraint failed: events_category_check. Run "empty", then "load" again.` });
    event.category = "training";
    await run("empty");
    expect((await archiveAndLoad()).stopped).toBeUndefined();
    expect((await run("compare")).equal).toBe(true);
  });
});

describe("after the switch", () => {
  it("load and empty refuse", async () => {
    await query(`INSERT INTO site_switches (key, is_on) VALUES ('live', 0)`);
    for (const command of ["load", "empty"]) expect(await run(command, { stamp: "x" })).toEqual({ stopped: "the site is live: this command doesn't run any more" });
    expect((await run("compare")).equal).toBe(true);
  });

  it("brings single rows, never over a row that differs", async () => {
    // Somebody signed up on the old side at the last moment, with Strava.
    const id = ids.member(1400);
    old.logins.push({ id, email: "Last@Example.test", created_at: "2026-07-01T00:00:00.25Z", email_confirmed_at: "2026-07-01T00:01:00Z" });
    old.tables.profiles.push({ ...old.tables.profiles[0], id, strava_athlete_id: 881400 });
    old.tables.profiles[3].city = "Bonn";
    await query(`UPDATE profiles SET city = 'Ulm' WHERE id = ?`, ids.member(4));
    old.tables.mail_settings.push({ ...old.tables.mail_settings[0], inbox: "last@example.test" });
    const answer = await run("changes");
    expect(answer.tables.user.added).toEqual([id]);
    expect(answer.tables.profiles).toEqual({ added: [id], changed: [{ id: ids.member(4), columns: ["city"] }], removed: [] });

    expect(await run("carry", { table: "profiles", id })).toEqual({ stopped: "profiles: FOREIGN KEY constraint failed" });
    expect(await run("carry", { table: "user", id })).toEqual({ result: "carried" });
    expect(await run("carry", { table: "profiles", id })).toEqual({ result: "carried" });
    expect(await run("carry", { table: "profiles", id })).toEqual({ result: "same" });
    expect(await query(`SELECT "accountId" FROM "account" WHERE "userId" = ?`, id)).toEqual([{ accountId: "881400" }]);
    expect(await query(`SELECT email, created_at FROM "user" WHERE id = ?`, id)).toEqual([{ email: "last@example.test", created_at: "2026-07-01T00:00:00.250000Z" }]);
    expect(await run("carry", { table: "profiles", id: ids.member(4), take_over: true })).toEqual({ result: "differs", columns: ["city", "updated_at"] });
    expect(await query(`SELECT city FROM profiles WHERE id = ?`, ids.member(4))).toEqual([{ city: "Ulm" }]);
    expect(await run("carry", { table: "mail_settings", id: answer.tables.mail_settings.added[0] })).toEqual({ result: "carried" });
    expect(await run("carry", { table: "profiles", id: ids.member(9999) })).toEqual({ stopped: "the old side has no such row" });
    for (const table of ["strava_join_sync_state", "account", "d1_migrations", "site_switches"]) expect(await run("carry", { table, id: "1" })).toEqual({ stopped: "this table isn't carried" });

    old.files["routes/late.gpx"] = "<gpx>late</gpx>";
    expect((await run("changes")).files.added).toEqual(["routes/late.gpx"]);
    expect(await run("carry", { table: "files", id: "routes/late.gpx" })).toEqual({ result: "carried" });
    expect(await run("carry", { table: "files", id: "routes/late.gpx" })).toEqual({ result: "same" });
  });

  it("never brings back what somebody deleted here, and reads no file for a row", async () => {
    await query(`DELETE FROM "user" WHERE id = ?`, ids.member(8));
    await env.FILES.delete("routes/more-002.gpx");
    const start = old.calls.length;
    for (const table of ["user", "profiles"]) expect(await run("carry", { table, id: ids.member(8) })).toEqual({ result: "was here and is gone" });
    expect(old.calls.slice(start).filter((line) => line.includes("/storage/"))).toEqual([]);
    expect(await run("carry", { table: "files", id: "routes/more-002.gpx" })).toEqual({ result: "was here and is gone" });
    expect(old.calls.filter((line) => line.startsWith("GET /storage/v1/object/")).slice(-1)).toEqual(["GET /storage/v1/object/event-routes/routes/more-002.gpx"]);
    expect(await query(`SELECT 1 FROM "user" WHERE id = ?`, ids.member(8))).toEqual([]);
  });

  it("lists what the old database made by itself, and never brings it", async () => {
    const event = { ...old.tables.events[11], id: ids.event(50), slug: "weekly-20270119", event_date: "2027-01-19" };
    old.tables.events.push(event, { ...event, id: ids.event(51), slug: "by-hand", recurrence: null, series_slug: null });
    old.tables.event_checkin_tokens.push({ ...old.tables.event_checkin_tokens[0], id: ids.row(4, 50), event_id: ids.event(50), token: ids.row(5, 50) });
    const answer = await run("changes");
    expect(answer.made_by_itself).toEqual({ events: [ids.event(50)], event_checkin_tokens: [ids.row(4, 50)] });
    expect(answer.tables.events.added).toEqual([ids.event(51)]);
    expect(answer.tables.event_checkin_tokens).toBeUndefined();
    for (const [table, id] of [["events", ids.event(50)], ["event_checkin_tokens", ids.row(4, 50)]]) expect(await run("carry", { table, id })).toEqual({ result: "made by itself, not carried" });
    expect(await run("carry", { table: "events", id: ids.event(51) })).toEqual({ result: "carried" });
  });

  it("takes over a newer Strava key only while the new side has the one it was given", async () => {
    const renew = (n: number) => Object.assign(old.tables.strava_tokens.find((row) => row.profile_id === ids.member(n))!, { access_token: `new-a${n}`, refresh_token: `new-r${n}`, updated_at: "2026-09-01T00:00:00+00:00" });
    renew(3);
    renew(6);
    await query(`UPDATE strava_tokens SET refresh_token = 'own' WHERE profile_id = ?`, ids.member(6)); // renewed here since
    // A later archive changes nothing about what the new side was given.
    await run("archive");
    expect((await run("changes")).newer_strava_keys).toEqual([ids.member(3)]);
    const order = { table: "strava_tokens", id: ids.member(3) };
    expect(await run("carry", order)).toEqual({ result: "newer on the old side", columns: ["access_token", "refresh_token", "updated_at"] });
    expect(await run("carry", { ...order, take_over: true })).toMatchObject({ result: "taken over" });
    expect(await query(`SELECT refresh_token, updated_at FROM strava_tokens WHERE profile_id = ?`, ids.member(3))).toEqual([{ refresh_token: "new-r3", updated_at: "2026-09-01T00:00:00.000000Z" }]);
    expect(await run("carry", { ...order, id: ids.member(6), take_over: true })).toMatchObject({ result: "differs" });
    expect(await query(`SELECT refresh_token FROM strava_tokens WHERE profile_id = ?`, ids.member(6))).toEqual([{ refresh_token: "own" }]);
  });
});
