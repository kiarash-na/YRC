import { getMigrations } from "better-auth/db/migration";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { member, SERVER, type Admin } from "@/db/access";
import { outbox } from "@/db/mail";
import { deleteMember, getLogin, seatOf, setBlocked, setContactEmail } from "@/db/members";
import { stravaKeys } from "@/db/strava";
import { setSwitch } from "@/db/switches";
import { auth, resetAuthForTests } from "@/lib/auth";
import { openLoginLink, requestLoginLink, startSessionFor, whoIs } from "@/lib/sign-in";
import { exchangeCode, linkStrava, memberOfAthlete, type StravaAnswer } from "@/lib/strava-login";
import { NOT_CHECKED } from "@/lib/turnstile";

import { env } from "../helpers/cloudflare-workers";
import { addMember, query, withDatabase } from "../helpers/db";

withDatabase();

const calls: string[] = [];
beforeEach(async () => {
  env.BETTER_AUTH_SECRET = "a-secret-of-this-test-with-many-letters";
  env.TURNSTILE_SECRET_KEY = "x";
  calls.length = 0;
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("siteverify")) return Response.json({ success: JSON.parse(String(init?.body)).response === "good" });
    if (url.includes("strava.com")) {
      return Response.json({ access_token: "a", refresh_token: "r", expires_at: 2_000_000_000, athlete: { id: 77, firstname: "Ada" } });
    }
    throw new Error(`no request expected: ${url}`);
  });
  resetAuthForTests();
  await query(`DELETE FROM "rateLimit"`);
  await query(`DELETE FROM mail_outbox`);
});

const from = (ip = "203.0.113.1", cookie?: string) => new Headers({ "cf-connecting-ip": ip, ...(cookie && { cookie }) });
const jar = (cookies: string[] | null) => (cookies ?? []).map((line) => line.split(";")[0]).join("; ");

async function lastLink(): Promise<{ token: string; type: string | null; subject: string }> {
  const [mail] = await outbox(SERVER);
  const url = new URL(/https?:\/\/\S+\/auth\/confirm\S+/.exec((mail.message as { text: string }).text)![0]);
  return { token: url.searchParams.get("token_hash")!, type: url.searchParams.get("type"), subject: mail.subject };
}
async function signInByMail(email: string): Promise<string | null> {
  await query(`DELETE FROM "rateLimit"`);
  await query(`DELETE FROM mail_outbox`);
  expect(await requestLoginLink(email, "/profile", "good", from())).toEqual({ status: "sent" });
  const cookies = await openLoginLink((await lastLink()).token, from());
  return (await whoIs(from(undefined, jar(cookies)))).user?.id ?? null;
}

const strava = (id: number, more: Partial<StravaAnswer["athlete"]> = {}): StravaAnswer => ({
  athlete: { id, firstname: "Mina", ...more },
  keys: { access_token: `a${id}`, refresh_token: `r${id}`, expires_at: "2033-05-18T03:33:20.000Z", scope: "read" },
});

describe("link by mail", () => {
  it("makes a member on the first link, which works once", async () => {
    expect(await requestLoginLink(" New.Person@Example.test ", "/events", "good", from())).toEqual({ status: "sent" });
    const link = await lastLink();
    expect(link).toMatchObject({ type: "signup", subject: "Confirm your YRC account" });
    expect(await query(`SELECT id FROM "user" WHERE email = 'new.person@example.test'`)).toHaveLength(0);

    const cookies = await openLoginLink(link.token, from());
    expect(cookies!.join()).toMatch(/yrc\.session_token=.*Max-Age=34560000.*HttpOnly.*SameSite=Lax/i);
    const { user } = await whoIs(from(undefined, jar(cookies)));
    expect(user!.email).toBe("new.person@example.test");
    const login = await getLogin(SERVER, user!.id);
    for (const time of [login!.created_at, login!.email_confirmed_at, login!.last_sign_in_at]) expect(time).toMatch(/\.\d{6}Z$/);
    expect(await query(`SELECT id FROM profiles WHERE id = ?`, user!.id)).toHaveLength(1);

    expect(await openLoginLink(link.token, from())).toBeNull();
    expect(await signInByMail("new.person@example.test")).toBe(user!.id);
    expect((await lastLink()).subject).toBe("Your YRC login link");
  });

  it("opens only once when clicked twice at the same moment", async () => {
    await requestLoginLink("twice@example.test", "/", "good", from());
    const { token } = await lastLink();
    const answers = await Promise.all([openLoginLink(token, from()), openLoginLink(token, from())]);
    expect(answers.filter(Boolean)).toHaveLength(1);
  });

  it("lives one hour", async () => {
    await requestLoginLink("hour@example.test", "/", "good", from());
    const { token } = await lastLink();
    const [row] = await query<{ expiresAt: string }>(`SELECT "expiresAt" FROM verification ORDER BY "createdAt" DESC LIMIT 1`);
    expect(Math.round((Date.parse(row.expiresAt) - Date.now()) / 60_000)).toBe(60);
    await query(`UPDATE verification SET "expiresAt" = ?`, new Date(Date.now() - 1000).toISOString());
    expect(await openLoginLink(token, from())).toBeNull();
  });

  it("works for every address a browser takes", async () => {
    for (const email of ["mina&ben@example.test", "a/b=c!d%e#f@example.test", "umlaut@example.xn--p1ai"]) expect(await signInByMail(email), email).toBeTruthy();
  });

  it("ends with the next mail, but not when that one couldn't be sent", async () => {
    const ask = async () => {
      await query(`DELETE FROM "rateLimit"`);
      return requestLoginLink("two@example.test", "/", "good", from());
    };
    await requestLoginLink("three@example.test", "/", "good", from());
    const other = (await lastLink()).token;
    await query(`INSERT INTO verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt") VALUES ('n', 'n', 'not json', '2099', '', '')`);
    await ask();
    const { token: one } = await lastLink();
    await query(`ALTER TABLE mail_outbox RENAME TO away`);
    expect((await ask()).status).toBe("error");
    await query(`ALTER TABLE away RENAME TO mail_outbox`);
    expect(await openLoginLink(one, from())).not.toBeNull();

    await ask();
    const { token: two } = await lastLink();
    await query(`DELETE FROM mail_outbox`);
    await ask();
    const { token: three } = await lastLink();
    expect(await openLoginLink(two, from())).toBeNull();
    expect(await openLoginLink(three, from())).not.toBeNull();
    expect(await openLoginLink(other, from())).not.toBeNull();
    expect(await query(`DELETE FROM verification WHERE id = 'n' RETURNING id`)).toHaveLength(1);
  });

  it("ends with the account: an open link doesn't make it again", async () => {
    const id = await addMember("Bye", { email: "bye@example.test" });
    await requestLoginLink("bye@example.test", "/", "good", from());
    const { token } = await lastLink();
    await deleteMember(member(id), id);
    expect(await openLoginLink(token, from())).toBeNull();
    expect(await query(`SELECT 1 FROM "user" WHERE email = 'bye@example.test'`)).toEqual([]);
  });

  it("keeps neither link nor token readable in the database", async () => {
    await requestLoginLink("hashed@example.test", "/", "good", from());
    const { token } = await lastLink();
    expect(JSON.stringify(await query(`SELECT * FROM verification`))).not.toContain(token);
  });

  it("refuses the invented Strava addresses, wrong ones and robots", async () => {
    expect((await requestLoginLink("strava-1@strava.yasrise.run", "/", "good", from())).status).toBe("error");
    expect((await requestLoginLink("nobody", "/", "good", from())).status).toBe("error");
    expect(await requestLoginLink("a@example.test", "/", "bad", from())).toEqual({ status: "error", message: NOT_CHECKED });
    expect(await requestLoginLink("a@example.test", "/", null, from())).toEqual({ status: "error", message: NOT_CHECKED });
    expect(await outbox(SERVER)).toHaveLength(0);
  });

  it("waits a minute between two mails to one address", async () => {
    await requestLoginLink("pause@example.test", "/", "good", from());
    const again = await requestLoginLink("PAUSE@example.test", "/", "good", from("203.0.113.9"));
    expect(again).toMatchObject({ status: "error", message: expect.stringMatching(/^A login link was just sent\. .* another in (59|60)s\.$/) });
  });

  it("lets a whole group in from one network, but not everything", async () => {
    const group = await Promise.all(
      Array.from({ length: 60 }, (_, i) => requestLoginLink(`runner${i}@example.test`, "/", "good", from("198.51.100.7"))),
    );
    expect(group.every((answer) => answer.status === "sent")).toBe(true);
    let refused = "";
    for (let i = 0; i < 60 && !refused; i += 1) {
      const answer = await requestLoginLink(`robot${i}@example.test`, "/", "good", from("198.51.100.7"));
      if (answer.status === "error") refused = answer.message;
    }
    expect(refused).toBe("Too many attempts. Wait a minute and try again.");
    expect((await requestLoginLink("elsewhere@example.test", "/", "good", from("198.51.100.8"))).status).toBe("sent");
  }, 60_000);
});

describe("sessions", () => {
  it("last 400 days and are prolonged by a visit, at most once a day", async () => {
    const id = await addMember();
    const cookie = jar(await startSessionFor(id, from()));
    const until = async () => Date.parse((await query<{ expiresAt: string }>(`SELECT "expiresAt" FROM session WHERE "userId" = ?`, id))[0].expiresAt);
    const day = 86_400_000;
    expect(Math.round((await until() - Date.now()) / day)).toBe(400);

    expect((await whoIs(from(undefined, cookie), true)).cookies).toEqual([]);
    await query(`UPDATE session SET "expiresAt" = ? WHERE "userId" = ?`, new Date(Date.now() + 300 * day).toISOString(), id);
    // Reading alone (a page) can't set cookies, so it changes nothing.
    expect((await whoIs(from(undefined, cookie))).cookies).toEqual([]);
    expect(Math.round((await until() - Date.now()) / day)).toBe(300);
    expect((await whoIs(from(undefined, cookie), true)).cookies.join()).toContain("Max-Age=34560000");
    expect(Math.round((await until() - Date.now()) / day)).toBe(400);
  });

  it("don't start for blocked members, and end with the block", async () => {
    const id = await addMember("Blocked", { email: "blocked@example.test" });
    const cookie = jar(await startSessionFor(id, from()));
    await requestLoginLink("blocked@example.test", "/", "good", from());
    const { token } = await lastLink();
    const admin: Admin = { kind: "admin", id: await addMember() };
    await setBlocked(admin, id, new Date("2126-01-01"));

    expect((await whoIs(from(undefined, cookie))).user).toBeNull();
    expect(await openLoginLink(token, from())).toBeNull();
    expect(await startSessionFor(id, from())).toBeNull();
    await query(`DELETE FROM "rateLimit"`);
    expect((await requestLoginLink("blocked@example.test", "/", "good", from())).status).toBe("error");

    // Even a session that is somehow still there doesn't count.
    await setBlocked(admin, id, null);
    const open = jar(await startSessionFor(id, from()));
    await query(`UPDATE "user" SET banned_until = '2126-01-01T00:00:00.000000Z' WHERE id = ?`, id);
    expect((await whoIs(from(undefined, open))).user).toBeNull();
  });

  it("don't believe a changed cookie", async () => {
    const id = await addMember();
    const cookie = jar(await startSessionFor(id, from()));
    expect((await whoIs(from(undefined, cookie))).user!.id).toBe(id);
    expect((await whoIs(from(undefined, cookie.replace(/=./, "=_")))).user).toBeNull();
  });

  it("have the tables Better Auth expects", async () => {
    const { toBeCreated, toBeAdded } = await getMigrations(auth().options);
    expect({ toBeCreated, toBeAdded }).toEqual({ toBeCreated: [], toBeAdded: [] });
  });

  it("ask the database once per request", async () => {
    const id = await addMember();
    const cookie = jar(await startSessionFor(id, from()));
    const real = env.DB as D1Database;
    const asked: string[] = [];
    env.DB = {
      batch: (list: D1PreparedStatement[]) => real.batch(list),
      exec: (text: string) => real.exec(text),
      prepare: (text: string) => (asked.push(text), real.prepare(text)),
    };
    resetAuthForTests();
    expect((await whoIs(from(undefined, cookie))).user!.id).toBe(id);
    env.DB = real;
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("join");
  });
});

describe("Strava", () => {
  it("asks nothing while the switch is off", async () => {
    process.env.STRAVA_CLIENT_ID = "1";
    process.env.STRAVA_CLIENT_SECRET = "s";
    expect(await exchangeCode("code")).toBeNull();
    expect(calls).toEqual([]);
    await setSwitch(SERVER, "strava", true);
    expect(await exchangeCode("code")).toMatchObject({ athlete: { id: 77 }, keys: { refresh_token: "r", expires_at: "2033-05-18T03:33:20.000Z" } });
    await setSwitch(SERVER, "strava", false);
  });

  it("is always the same member: Strava, then an address, then mail, then Strava", async () => {
    const made = await memberOfAthlete(strava(501));
    if (typeof made === "string") throw new Error(made);
    expect(await getLogin(SERVER, made.id)).toMatchObject({ email: "strava-501@strava.yasrise.run", email_confirmed_at: expect.any(String) });
    expect(await setContactEmail(SERVER, made.id, "mina@example.test")).toBe("ok");
    expect(await signInByMail("mina@example.test")).toBe(made.id);

    expect(await memberOfAthlete(strava(501, { firstname: "Other" }))).toEqual({ id: made.id });
    const session = await startSessionFor(made.id, from());
    expect((await whoIs(from(undefined, jar(session)))).user!.id).toBe(made.id);
    expect(await query(`SELECT first_name FROM profiles WHERE id = ?`, made.id)).toEqual([{ first_name: "Mina" }]);

    // The keys are in their own table and nowhere else.
    expect(await stravaKeys(SERVER, made.id)).toMatchObject({ access_token: "a501", refresh_token: "r501" });
    const accounts = await query(`SELECT "accountId", "accessToken", "refreshToken" FROM account WHERE "userId" = ?`, made.id);
    expect(accounts).toEqual([{ accountId: "501", accessToken: null, refreshToken: null }]);
  });

  it("lets no blocked member in", async () => {
    const made = await memberOfAthlete(strava(903));
    if (typeof made === "string") throw new Error(made);
    await setBlocked({ kind: "admin", id: await addMember() }, made.id, new Date("2126-01-01"));
    expect(await memberOfAthlete(strava(903))).toEqual({ id: made.id });
    expect(await startSessionFor(made.id, from())).toBeNull();
  });

  it("makes one member when two tabs come back at once", async () => {
    const [one, two] = await Promise.all([memberOfAthlete(strava(502)), memberOfAthlete(strava(502))]);
    expect(one).toEqual(two);
    expect(await query(`SELECT id FROM profiles WHERE strava_athlete_id = 502`)).toHaveLength(1);
  });

  it("links to a signed-in member, never the number of somebody else", async () => {
    const first = await addMember("");
    const second = await addMember("Ben");
    expect(await linkStrava(first, strava(503))).toBe("ok");
    expect(await query(`SELECT first_name FROM profiles WHERE id = ?`, first)).toEqual([{ first_name: "Mina" }]);
    expect(await linkStrava(second, strava(503))).toBe("taken");
    expect(await stravaKeys(SERVER, second)).toBeNull();
  });

  it("never gives an admin seat to an invented address", async () => {
    const made = (await memberOfAthlete(strava(504))) as { id: string };
    await query(`INSERT INTO admins (email) VALUES ('strava-504@strava.yasrise.run')`);
    expect(await seatOf(SERVER, made.id)).toBeNull();
    await query(`UPDATE admins SET strava_athlete_id = 504`);
    expect(await seatOf(SERVER, made.id)).not.toBeNull();
    await query(`DELETE FROM admins`);
  });
});
