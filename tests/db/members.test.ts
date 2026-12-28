import { beforeAll, describe, expect, it } from "vitest";

import { member, SERVER, type Admin } from "@/db/access";
import { keepMails, outbox } from "@/db/mail";
import * as members from "@/db/members";
import * as strava from "@/db/strava";
import { adminAdjustPoints, addScoreAction } from "@/db/points";
import { registerForEvent } from "@/db/registrations";

import { addEvent, addMember, query, withDatabase } from "../helpers/db";

withDatabase();

let admin: Admin;
const strangers = (id: string) => [member(id), null] as unknown as Admin[];
beforeAll(async () => {
  admin = { kind: "admin", id: await addMember("Admin", { email: "admin@example.test" }) };
  await addScoreAction(SERVER, { key: "admin_adjustment", points: 0, description: "By hand" });
});

const keys = (n = 1) => ({ access_token: `access-${n}`, refresh_token: `refresh-${n}`, expires_at: "2027-01-01T00:00:00Z", scope: "read" });
const fields = { first_name: "Ada", last_name: "", avatar_url: null, city: null, country: null };

describe("a new sign-in", () => {
  it("gets a profile and our own times; a copied one keeps its own", async () => {
    const id = await addMember("New", { confirmed: false });
    const login = await members.getLogin(member(id), id);
    expect(login).toMatchObject({ created_at: expect.stringMatching(/^\d{4}-.*\.\d{6}Z$/), email_confirmed_at: null });
    await query(`UPDATE "user" SET "emailVerified" = 1 WHERE id = ?`, id);
    const confirmed = (await members.getLogin(member(id), id))!.email_confirmed_at;
    expect(confirmed).toMatch(/\.\d{6}Z$/);
    await query(`UPDATE "user" SET "emailVerified" = 1, name = 'x' WHERE id = ?`, id);
    expect((await members.getLogin(member(id), id))!.email_confirmed_at).toBe(confirmed);

    const copied = crypto.randomUUID();
    const at = "2024-01-01T00:00:00.123456Z";
    await query(
      `INSERT INTO "user" (id, email, "emailVerified", "createdAt", "updatedAt", created_at) VALUES (?, ?, 0, '2024-01-01T00:00:00.123Z', '2024-01-01T00:00:00.123Z', ?)`,
      copied, "copied@example.test", at);
    expect(await members.getLogin(member(copied), copied)).toMatchObject({ created_at: at, email_confirmed_at: null });
    expect(await members.getProfile(member(copied), copied)).toBeNull();
  });
});

describe("own rows only", () => {
  it("a member reads and changes only their own", async () => {
    const [a, b] = [await addMember("A"), await addMember("B")];
    expect(await members.updateProfile(member(a), a, { first_name: "Änne", leaderboard_opt_out: true })).toBe(true);
    expect(await members.getProfile(member(a), a)).toMatchObject({ first_name: "Änne", leaderboard_opt_out: true });
    await expect(members.updateProfile(member(a), a, { strava_athlete_id: 1 } as never)).rejects.toThrow("Unknown column");
    for (const call of [
      () => members.getProfile(member(b), a),
      () => members.updateProfile(member(b), a, { first_name: "x" }),
      () => members.getLogin(member(b), a),
      () => members.memberRegistrations(member(b), a),
      () => members.memberAttendance(member(b), a),
      () => members.memberPoints(member(b), a),
      () => members.deleteMember(member(b), a),
    ]) await expect(call()).rejects.toThrow("Not allowed");
    for (const who of strangers(a)) {
      for (const call of [
        () => members.memberList(who),
        () => members.emailsOf(who, [a]),
        () => members.namesOf(who, [a]),
        () => members.memberCount(who),
        () => members.setBlocked(who, a, null),
        () => members.seats(who),
        () => members.addSeat(who, "x@example.test"),
        () => members.linkSeat(who, "x", 1),
        () => members.removeSeat(who, "x"),
        () => members.seatOf(who as never, a),
        () => members.findByEmail(who as never, "x"),
        () => members.isBlockedNow(who as never, a),
        () => members.noteSignIn(who as never, a),
        () => members.dropOlderLinks(who as never, "x"),
        () => members.setContactEmail(who as never, a, "x@example.test"),
        () => members.noteVerifyMails(who as never, a, []),
        () => strava.stravaKeys(who as never, a),
        () => strava.renewStravaKeys(who as never, a, "", keys()),
        () => strava.saveStravaLink(who as never, a, 1, fields, keys()),
        () => strava.findByAthlete(who as never, 1),
        () => strava.joinSyncMembers(who),
        () => strava.joinSweepState(who),
        () => strava.lockJoinSweep(who, 1),
        () => strava.finishJoinSweep(who, {} as never),
        () => strava.noteChecked(who as never, a, null),
        () => strava.forgetJoins(who as never, a),
        () => strava.dropOverJoins(who as never),
        () => strava.stravaLinkedEvents(who),
      ]) await expect(call()).rejects.toThrow("Not allowed");
    }
    await expect(strava.stravaKeys(admin as never, a)).rejects.toThrow("Not allowed");
  });
});

describe("admin seats", () => {
  it("at most three, by linked athlete or confirmed address, never by an invented one", async () => {
    await members.addSeat(admin, "Seat@Example.test");
    await members.addSeat(admin, "strava-77@strava.yasrise.run");
    await members.addSeat(admin, "other@example.test");
    await expect(members.addSeat(admin, "fourth@example.test")).rejects.toThrow("Maximum of 3 admins allowed");
    await members.removeSeat(admin, (await members.seats(admin)).find((s) => s.email === "other@example.test")!.id);
    await expect(members.addSeat(admin, "seat@example.test")).rejects.toThrow(/UNIQUE/);

    const unconfirmed = await addMember("U", { email: "seat@example.test", confirmed: false });
    expect(await members.seatOf(SERVER, unconfirmed)).toBeNull();
    await query(`UPDATE "user" SET "emailVerified" = 1 WHERE id = ?`, unconfirmed);
    expect(await members.seatOf(SERVER, unconfirmed)).toMatchObject({ email: "seat@example.test" });

    const invented = await addMember("I", { email: "strava-77@strava.yasrise.run", athlete: 77 });
    expect(await members.seatOf(SERVER, invented)).toBeNull();
    const seat = (await members.seats(admin)).find((s) => s.email.startsWith("strava-77"))!;
    await members.linkSeat(admin, seat.id, 77);
    expect(await members.seatOf(SERVER, invented)).toMatchObject({ strava_athlete_id: 77 });
    expect((await members.memberList(admin)).filter((m) => m.is_admin).map((m) => m.id).sort()).toEqual([unconfirmed, invented].sort());

    await members.setBlocked(admin, invented, new Date("2125-01-01"));
    expect(await members.seatOf(SERVER, invented)).toBeNull();
  });
});

describe("blocking and deleting", () => {
  it("ends open sessions, and is over after its day", async () => {
    const id = await addMember("Blocked");
    await query(`INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId") VALUES ('s', '2099-01-01', 't', '', '', ?)`, id);
    expect(await members.setBlocked(admin, id, new Date("2125-01-01T00:00:00Z"))).toBe(true);
    expect(await query(`SELECT 1 FROM "session" WHERE "userId" = ?`, id)).toEqual([]);
    expect(await members.isBlockedNow(SERVER, id)).toBe(true);
    await members.setBlocked(admin, id, new Date("2020-01-01T00:00:00Z"));
    expect(await members.isBlockedNow(SERVER, id)).toBe(false);
    await members.setBlocked(admin, id, null);
    expect((await members.getLogin(admin, id))!.banned_until).toBeNull();
  });

  it("takes everything of a member along, and keeps what they did as admin", async () => {
    const id = await addMember("Gone", { athlete: 4711 });
    const other = await addMember("Stays");
    const event = await addEvent(5);
    await registerForEvent(member(id), event);
    await strava.saveStravaLink(SERVER, id, 4711, fields, keys());
    await strava.setJoinSync(member(id), true);
    await adminAdjustPoints({ kind: "admin", id }, id, 5, "x");
    await adminAdjustPoints({ kind: "admin", id }, other, 5, "x");
    expect(await members.deleteMember(member(id), id)).toEqual({ status: "deleted", freed: [event] });
    for (const table of ["profiles WHERE id", "strava_tokens WHERE profile_id", "strava_join_sync WHERE profile_id", "event_registrations WHERE profile_id",
      "score_entries WHERE profile_id", `"account" WHERE "userId"`]) expect(await query(`SELECT 1 FROM ${table} = ?`, id), table).toEqual([]);
    expect(await query(`SELECT points, created_by FROM score_entries WHERE profile_id = ?`, other)).toEqual([{ points: 5, created_by: null }]);
    expect(await members.deleteMember(admin, id)).toEqual({ status: "not_found" });
  });

  it("frees only confirmed places at coming events, and takes login links and kept mails along", async () => {
    const id = await addMember("Leaves", { email: "leaves@example.test" });
    const [full, open, over] = [await addEvent(5, { capacity: 1 }), await addEvent(4), await addEvent(0)];
    await registerForEvent(member(await addMember("First")), full);
    for (const event of [full, open, over]) await registerForEvent(member(id), event);
    await query(`UPDATE events SET is_past = 1 WHERE id = ?`, over);
    const link = (email: string) => JSON.stringify({ type: "magic-link", email });
    for (const [key, value] of [["a", link("leaves@example.test")], ["b", link("stays@example.test")], ["c", "not json"]])
      await query(`INSERT INTO verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt") VALUES (?, ?, ?, '2099', '', '')`, key, key, value);
    const kept = { kind: "x", subject: "", message: {} };
    await keepMails(SERVER, [
      { ...kept, recipients: ["Leaves@example.test"] }, { ...kept, recipients: ["L <leaves@example.test>"] },
      { ...kept, recipients: ["xleaves@example.test"] }, { ...kept, recipients: ["other@example.test"] },
    ]);
    expect(await members.deleteMember(member(id), id)).toEqual({ status: "deleted", freed: [open] });
    expect((await query<{ id: string }>(`SELECT id FROM verification ORDER BY id`)).map((row) => row.id)).toEqual(["b", "c"]);
    expect((await outbox(SERVER)).flatMap((mail) => mail.recipients).sort()).toEqual(["other@example.test", "xleaves@example.test"]);
  });

  it("refuses to delete who holds a seat, by number or by any address, and to block oneself", async () => {
    await query(`DELETE FROM admins`);
    await members.addSeat(admin, "Holder@example.test");
    await members.addSeat(admin, "elsewhere@example.test");
    await members.linkSeat(admin, (await members.seats(admin)).find((seat) => seat.email.startsWith("elsewhere"))!.id, 808);
    const byAddress = await addMember("H", { email: "holder@example.test", confirmed: false });
    const byNumber = await addMember("N", { athlete: 808 });
    await keepMails(SERVER, [{ kind: "x", subject: "", message: {}, recipients: ["holder@example.test"] }]);
    for (const id of [byAddress, byNumber]) for (const who of [admin, member(id)])
      expect(await members.deleteMember(who, id)).toEqual({ status: "seat" });
    expect(await query(`SELECT 1 FROM "user" WHERE id IN (?, ?)`, byAddress, byNumber)).toHaveLength(2);
    expect((await outbox(SERVER)).flatMap((mail) => mail.recipients)).toContain("holder@example.test");
    await query(`DELETE FROM admins`);

    await expect(members.setBlocked(admin, admin.id, new Date("2125-01-01"))).rejects.toThrow("Not allowed");
    expect(await members.setBlocked(admin, admin.id, null)).toBe(true);
  });
});

describe("a contact address", () => {
  it("takes the place of an invented one, and of nothing else", async () => {
    const id = await addMember("S", { email: "strava-99@strava.yasrise.run", athlete: 99 });
    expect(await members.setContactEmail(SERVER, id, "admin@example.test")).toBe("taken");
    expect(await members.setContactEmail(SERVER, id, " Real@Example.test ")).toBe("ok");
    expect(await members.getLogin(member(id), id)).toMatchObject({ email: "real@example.test", email_confirmed_at: expect.any(String) });
    expect(await members.setContactEmail(SERVER, id, "second@example.test")).toBe("already_set");
    expect(await members.findByEmail(SERVER, "REAL@example.test")).toBe(id);
    await members.noteVerifyMails(SERVER, id, [1, 2]);
    expect((await members.getLogin(member(id), id))!.email_verify_sent_at).toEqual([1, 2]);
  });
});

describe("the list", () => {
  it("has every member once, with sums, and hides invented addresses", async () => {
    const id = await addMember("Sum", { email: "strava-5@strava.yasrise.run", athlete: 5 });
    await adminAdjustPoints(admin, id, 7, "x");
    await adminAdjustPoints(admin, id, -2, "x");
    await registerForEvent(member(id), await addEvent(5));
    const rows = await members.memberList(admin);
    expect(rows).toHaveLength((await query(`SELECT id FROM profiles p WHERE 1`)).length);
    expect(rows.find((r) => r.id === id)).toMatchObject({ email: null, total_points: 5, registrations: 1, check_ins: 0, last_check_in_at: null, is_admin: false });
    expect((await members.memberPoints(member(id), id, 1))[0]).toMatchObject({ points: -2, events: null, score_actions: { description: "By hand" } });
    expect((await members.memberRegistrations(member(id), id))[0]).toMatchObject({ status: "confirmed", via_strava: false, events: { is_past: false, title: "Test event" } });
  });
});

describe("Strava", () => {
  it("one athlete belongs to one member, with one set of keys and an account row without any", async () => {
    const [a, b] = [await addMember("A"), await addMember("B")];
    expect(await strava.saveStravaLink(SERVER, a, 1001, fields, keys())).toBe("ok");
    expect(await strava.saveStravaLink(SERVER, a, 1001, fields, keys(2))).toBe("ok");
    expect(await strava.saveStravaLink(SERVER, b, 1001, fields, keys(3))).toBe("taken");
    expect(await strava.stravaKeys(SERVER, b)).toBeNull();
    expect(await strava.stravaKeys(SERVER, a)).toEqual({ ...keys(2), expires_at: "2027-01-01T00:00:00.000000Z" });
    expect(await query(`SELECT "accountId", "accessToken", "refreshToken" FROM "account" WHERE "userId" = ?`, a)).toEqual([
      { accountId: "1001", accessToken: null, refreshToken: null },
    ]);
    await expect(query(`UPDATE "account" SET "accessToken" = 'x' WHERE "userId" = ?`, a)).rejects.toThrow(/CHECK/);
    expect(await strava.findByAthlete(SERVER, 1001)).toBe(a);
    // Another athlete takes the place of the first.
    expect(await strava.saveStravaLink(SERVER, a, 1002, fields, keys(4))).toBe("ok");
    expect(await query(`SELECT "accountId" FROM "account" WHERE "userId" = ?`, a)).toEqual([{ accountId: "1002" }]);
  });

  it("a renewed key never replaces a newer one", async () => {
    const id = await addMember("R");
    await strava.saveStravaLink(SERVER, id, 2001, fields, keys(1));
    expect(await strava.renewStravaKeys(SERVER, id, "refresh-1", keys(2))).toBe(true);
    expect(await strava.renewStravaKeys(SERVER, id, "refresh-1", keys(3))).toBe(false);
    expect((await strava.stravaKeys(SERVER, id))!.refresh_token).toBe("refresh-2");
  });

  it("consent needs a linked account, and turning it off forgets the joins", async () => {
    const id = await addMember("C");
    expect(await strava.myJoinSync(member(id))).toMatchObject({ linked: false, enabled: false });
    expect(await strava.setJoinSync(member(id), true)).toBe("no_strava");
    await strava.saveStravaLink(SERVER, id, 3001, fields, keys());
    expect(await strava.setJoinSync(member(id), true)).toBe("enabled");
    await strava.noteChecked(SERVER, id, "Some error");
    expect(await strava.myJoinSync(member(id))).toMatchObject({ linked: true, enabled: true, checked_at: expect.any(String), error: "Some error" });
    await strava.setJoinSync(member(id), true);
    expect(await strava.myJoinSync(member(id))).toMatchObject({ enabled: true, checked_at: null, error: null });

    const [open, over] = [await addEvent(5, { registration_url: "https://www.strava.com/clubs/1/group_events/2" }), await addEvent(-2)];
    await query(`INSERT INTO strava_event_joins (profile_id, event_id) VALUES (?, ?), (?, ?)`, id, open, id, over);
    expect((await strava.stravaLinkedEvents(SERVER)).map((e) => e.id)).toEqual([open]);
    expect(await strava.dropOverJoins(SERVER)).toBe(1);
    expect(await strava.seenJoins(member(id))).toMatchObject([{ events: { title: "Test event" } }]);
    expect((await strava.joinSyncMembers(SERVER)).map((m) => m.profile_id)).toContain(id);
    expect(await strava.setJoinSync(member(id), false)).toBe("disabled");
    expect(await strava.seenJoins(member(id))).toEqual([]);
    expect(await strava.myJoinSync(member(id))).toMatchObject({ linked: true, enabled: false });
  });

  it("one sweep at a time, and a crashed one lets go", async () => {
    const now = new Date();
    const got = await Promise.all(Array.from({ length: 5 }, () => strava.lockJoinSweep(SERVER, 240_000, now)));
    expect(got.filter(Boolean)).toHaveLength(1);
    expect(await strava.lockJoinSweep(SERVER, 240_000, new Date(now.getTime() + 240_001))).toBe(true);
    await strava.finishJoinSweep(SERVER, { checked: 3, changes: 1, error: null, readUsage: "8/200,22/2000" });
    await strava.finishJoinSweep(SERVER, { checked: 4, changes: 0, error: "x", readUsage: null });
    expect(await strava.joinSweepState(admin)).toMatchObject({ last_checked: 4, last_error: "x", read_usage: "8/200,22/2000" });
    expect(await strava.lockJoinSweep(SERVER, 1)).toBe(true);
  });
});
