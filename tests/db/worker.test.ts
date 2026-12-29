import { beforeEach, describe, expect, it, vi } from "vitest";

import { member, SERVER } from "@/db/access";
import { berlinDay, addDays } from "@/db/time";
import * as strava from "@/db/strava";
import { setSwitch, SWITCHES } from "@/db/switches";
import { whoIs } from "@/lib/sign-in";

import { SCHEDULES } from "../../worker/schedules";
import { runJob } from "../../worker/jobs";
import { env } from "../helpers/cloudflare-workers";
import { addEvent, addMember, query, withDatabase } from "../helpers/db";

/** Jobs, Strava sync, photos and route files on a real D1 and R2, with a made-up internet. */

vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (work: () => unknown) => void work() }));
vi.mock("@/lib/sign-in", () => ({ whoIs: vi.fn() }));

withDatabase();

type Answer = (url: string, init?: RequestInit) => Response | undefined;
let answer: Answer = () => undefined;
const calls: { url: string; body: string; auth: string | null }[] = [];

beforeEach(async () => {
  calls.length = 0;
  answer = () => undefined;
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: String(init?.body ?? ""), auth: new Headers(init?.headers).get("authorization") });
    const got = answer(url, init);
    if (!got) throw new Error(`no request expected: ${url}`);
    return got;
  });
  vi.spyOn(console, "info").mockImplementation(() => {});
  for (const key of SWITCHES) await setSwitch(SERVER, key, false);
  for (const table of ["events", '"user"', "strava_tokens"]) await query(`DELETE FROM ${table}`);
});

describe("jobs", () => {
  const now = new Date();

  it("each does nothing while its own switch is off, and asks nobody", async () => {
    const over = await addEvent(-3);
    await setSwitch(SERVER, "mail", true);
    await setSwitch(SERVER, "strava", true);
    for (const cron of Object.values(SCHEDULES)) await runJob(cron, now);
    expect(calls).toEqual([]);
    expect(await query(`SELECT is_past FROM events WHERE id = ?`, over)).toEqual([{ is_past: 0 }]);
    expect(await query(`SELECT last_run_at FROM strava_join_sync_state`)).toEqual([{ last_run_at: null }]);
  });

  it("events: closes what is over and keeps six weeks open, once", async () => {
    await setSwitch(SERVER, "job_events", true);
    const over = await addEvent(-3);
    const first = await addEvent(1, { recurrence: "weekly", slug: "sunday", series_slug: "sunday" });
    await runJob(SCHEDULES.events, now);
    await runJob(SCHEDULES.events, now);
    expect(await query(`SELECT is_past FROM events WHERE id = ?`, over)).toEqual([{ is_past: 1 }]);
    const weeks = await query<{ event_date: string }>(`SELECT event_date FROM events WHERE series_slug = 'sunday' ORDER BY event_date`);
    expect(weeks.map((w) => w.event_date)).toEqual([0, 7, 14, 21, 28, 35].map((d) => addDays(addDays(berlinDay(now), 1), d)));
    expect(first).toBeTruthy();
  });

  it("events: also drops ended sessions and old counts, and keeps the rest", async () => {
    await setSwitch(SERVER, "job_events", true);
    const id = await addMember("Ada");
    const day = 86_400_000;
    const iso = (days: number) => new Date(now.getTime() + days * day).toISOString();
    for (const [key, days] of [["ended", -1], ["open", 5]] as const) {
      await query(`INSERT INTO session (id, token, "userId", "expiresAt", "createdAt", "updatedAt") VALUES (?1, ?1, ?2, ?3, ?3, ?3)`, key, id, iso(days));
      await query(`INSERT INTO verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt") VALUES (?1, ?1, 'x', ?2, ?2, ?2)`, key, iso(days));
    }
    await query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ('a', 'old', 1, ?), ('b', 'new', 1, ?)`, now.getTime() - 2 * day, now.getTime());
    for (const [subject, days] of [["old", -7.1], ["fresh", -6.9]] as const)
      await query(`INSERT INTO mail_outbox (kind, recipients, subject, message, created_at) VALUES ('x', '[]', ?, '{}', ?)`, subject, iso(days).replace("Z", "000Z"));
    for (const mail of [false, true]) {
      await setSwitch(SERVER, "mail", mail);
      await runJob(SCHEDULES.events, now);
      expect(await query(`SELECT subject FROM mail_outbox`)).toEqual([{ subject: "fresh" }]);
      await query(`INSERT INTO mail_outbox (kind, recipients, subject, message, created_at) VALUES ('x', '[]', 'old', '{}', '2020-01-01T00:00:00.000000Z')`);
    }
    await setSwitch(SERVER, "mail", false);
    expect(await query(`SELECT id FROM session`)).toEqual([{ id: "open" }]);
    expect(await query(`SELECT id FROM verification`)).toEqual([{ id: "open" }]);
    expect(await query(`SELECT key FROM "rateLimit"`)).toEqual([{ key: "new" }]);
  });

  it("instagram: renews a key that is a week old, and stores the new one", async () => {
    await setSwitch(SERVER, "job_instagram", true);
    const ago = new Date(now.getTime() - 8 * 86_400_000).toISOString().replace("Z", "000Z");
    const until = new Date(now.getTime() + 50 * 86_400_000).toISOString().replace("Z", "000Z");
    await query(`INSERT INTO instagram_connection (ig_user_id, username, access_token, token_expires_at, connected_at) VALUES ('1', 'yrc', 'old', ?, ?)`, until, ago);
    answer = (url) => (url.startsWith("https://graph.instagram.com/refresh_access_token") ? Response.json({ access_token: "new", expires_in: 5_184_000 }) : undefined);
    await runJob(SCHEDULES.instagram, now);
    expect(calls).toHaveLength(1);
    expect(await query(`SELECT access_token FROM instagram_connection`)).toEqual([{ access_token: "new" }]);
    await runJob(SCHEDULES.instagram, now);
    expect(calls).toHaveLength(1);
  });

  it("says so for a schedule nobody knows", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await runJob("1 2 3 4 5", now);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("Strava joins", () => {
  const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
  const fields = { first_name: "Mina", last_name: "", avatar_url: null, city: null, country: null };
  const club = "https://www.strava.com/clubs/1/group_events/99";

  async function joined(expiresIn: number) {
    const id = await addMember("Mina");
    await strava.saveStravaLink(SERVER, id, 5001, fields, { access_token: "a1", refresh_token: "r1", expires_at: iso(expiresIn), scope: "read" });
    await strava.setJoinSync(member(id), true);
    const event = await addEvent(5, { registration_url: club });
    const [{ event_date }] = await query<{ event_date: string }>(`SELECT event_date FROM events WHERE id = ?`, event);
    answer = (url) => {
      if (url.includes("/oauth/token")) return Response.json({ access_token: "a2", refresh_token: "r2", expires_at: Math.floor(Date.now() / 1000) + 21_600 });
      if (url.includes("/group_events/99")) {
        return Response.json({ id: 99, joined: true, upcoming_occurrences: [`${event_date}T08:00:00Z`] });
      }
    };
    return { id, event };
  }

  it("asks nothing while the switch is off, and keeps the consent even without keys", async () => {
    const { runStravaJoinSweep, checkOneMember } = await import("@/lib/strava-sync");
    const { id } = await joined(3_600_000);
    await query(`DELETE FROM strava_tokens`);
    await setSwitch(SERVER, "job_strava_joins", true);
    await runJob(SCHEDULES.strava_joins, new Date());
    expect(await runStravaJoinSweep({ force: true })).toMatchObject({ skipped: "off" });
    expect(await checkOneMember(id)).toMatchObject({ status: "off" });
    expect(calls).toEqual([]);
    expect(await query(`SELECT profile_id FROM strava_join_sync`)).toEqual([{ profile_id: id }]);
  });

  it("a moved account: the expired key is renewed, stored at once, and the join registers", async () => {
    vi.stubEnv("STRAVA_CLIENT_ID", "1");
    vi.stubEnv("STRAVA_CLIENT_SECRET", "s");
    const { id, event } = await joined(-1000);
    await setSwitch(SERVER, "strava", true);
    await setSwitch(SERVER, "job_strava_joins", true);
    await runJob(SCHEDULES.strava_joins, new Date());
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([expect.stringContaining("/oauth/token"), expect.stringContaining("/group_events/99")]);
    expect(calls[0].body).toContain("r1");
    expect(calls[1].auth).toBe("Bearer a2");
    expect(await strava.stravaKeys(SERVER, id)).toMatchObject({ access_token: "a2", refresh_token: "r2" });
    expect(await query(`SELECT event_id, via_strava FROM event_registrations WHERE profile_id = ?`, id)).toEqual([{ event_id: event, via_strava: 1 }]);
    expect(await query(`SELECT last_checked, last_changes, last_error FROM strava_join_sync_state`)).toEqual([{ last_checked: 1, last_changes: 1, last_error: null }]);
    vi.unstubAllEnvs();
  });
});

describe("/avatar", () => {
  const photo = "https://dgalywyr863hv.cloudfront.net/pictures/athletes/1/2/3/large.jpg";
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const kept = new Map<string, Response>();
  beforeEach(async () => {
    kept.clear();
    vi.stubGlobal("caches", {
      default: {
        match: async (key: Request) => kept.get(key.url)?.clone(),
        put: async (key: Request, value: Response) => void kept.set(key.url, value),
      },
    });
    await query(`UPDATE profiles SET avatar_url = ? WHERE id = ?`, photo, await addMember("Ada"));
  });
  const get = async (url: string) => {
    const { GET } = await import("@/app/avatar/route");
    return GET(new Request(`https://yasrise.run/avatar?u=${encodeURIComponent(url)}`));
  };

  it("brings a member's photo, and asks for it once", async () => {
    answer = () => new Response(jpeg, { headers: { "content-type": "application/octet-stream" } });
    for (let i = 0; i < 2; i++) {
      const got = await get(photo);
      expect(got.status).toBe(200);
      expect(got.headers.get("content-type")).toBe("image/jpeg");
      expect(new Uint8Array(await got.arrayBuffer())).toEqual(jpeg);
    }
    expect(calls).toHaveLength(1);
  });

  it("is no open door: strange photos, redirects and web pages are 404, and not kept", async () => {
    expect((await get(photo.replace("/1/", "/9/"))).status).toBe(404);
    expect(calls).toEqual([]);
    answer = () => new Response(null, { status: 302, headers: { location: "https://example.test/" } });
    expect((await get(photo)).status).toBe(404);
    answer = () => new Response("<html>", { headers: { "content-type": "text/html" } });
    expect((await get(photo)).status).toBe(404);
    expect(kept.size).toBe(0);
  });
});

describe("route files", () => {
  const get = async (file: string) => {
    const { GET } = await import("@/app/routes/[file]/route");
    return GET(new Request(`https://yasrise.run/routes/${file}`), { params: Promise.resolve({ file }) });
  };
  it("come from the bucket; anything else is 404", async () => {
    const name = `${crypto.randomUUID()}.gpx`;
    await (env.FILES as R2Bucket).put(`routes/${name}`, "<gpx/>");
    await (env.FILES as R2Bucket).put("secret.txt", "x");
    const got = await get(name);
    expect(await got.text()).toBe("<gpx/>");
    expect(got.headers.get("content-type")).toBe("application/gpx+xml");
    expect((await get(`${crypto.randomUUID()}.gpx`)).status).toBe(404);
    expect((await get("../secret.txt")).status).toBe(404);
  });
});

describe("/api/registrations", () => {
  const ask = async (ids: string[]) => {
    const { GET } = await import("@/app/api/registrations/route");
    return GET(new Request(`https://yasrise.run/api/registrations?ids=${ids.join(",")}`));
  };
  it("gives guests the counts, and members only their own place", async () => {
    const [ada, ben] = [await addMember("Ada"), await addMember("Ben")];
    const event = await addEvent(5, { capacity: 1 });
    await query(`INSERT INTO event_registrations (event_id, profile_id) VALUES (?, ?)`, event, ada);
    await query(`INSERT INTO event_registrations (event_id, profile_id, status) VALUES (?, ?, 'waitlisted')`, event, ben);

    vi.mocked(whoIs).mockResolvedValue({ user: null, cookies: [] } as never);
    const guest = await ask([event, "nonsense"]);
    expect(guest.headers.get("cache-control")).toBe("no-store");
    const seen = await guest.json();
    expect(seen).toMatchObject({ availability: { [event]: { confirmed: 1, waitlisted: 1 } }, member: null });
    expect(JSON.stringify(seen)).not.toContain(ada);

    vi.mocked(whoIs).mockResolvedValue({ user: { id: ben, email: "strava-1@strava.yasrise.run" }, cookies: ["a=b; Path=/"] } as never);
    const mine = await ask([event]);
    expect(mine.headers.get("set-cookie")).toBe("a=b; Path=/");
    expect(await mine.json()).toMatchObject({ member: { canEmail: false, mine: { [event]: { status: "waitlisted", position: 1 } } } });

    // The Strava offer alone may fail; the places still come.
    await query(`ALTER TABLE strava_join_sync RENAME TO away`);
    const without = (await (await ask([event])).json()) as { member: unknown };
    await query(`ALTER TABLE away RENAME TO strava_join_sync`);
    expect(without.member).toMatchObject({ mine: { [event]: { status: "waitlisted" } }, strava: { linked: false, enabled: false } });
  });
});

describe("uploads to ImageKit", () => {
  it("ask nothing while the switch is off, even with a key", async () => {
    vi.stubEnv("IMAGEKIT_PRIVATE_KEY", "private_x");
    const { moveFiles, uploadFile, UPLOADS_OFF } = await import("@/lib/media-library");
    await expect(uploadFile(new Blob(["x"]) as never, "x.jpg", "/YRC" as never)).rejects.toThrow(UPLOADS_OFF);
    expect((await moveFiles(["/YRC/a.jpg"], "/YRC/b")).size).toBe(0);
    expect(calls).toEqual([]);
    vi.unstubAllEnvs();
  });
});
