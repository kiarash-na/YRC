import { beforeAll, describe, expect, it } from "vitest";

import { member, SERVER, type Admin } from "@/db/access";
import { deleteEvent } from "@/db/events";
import * as points from "@/db/points";
import { participantCounts } from "@/db/registrations";

import { addEvent, addMember, query, withDatabase } from "../helpers/db";

// Ports the check-in and points half of supabase/tests/participants.test.sql.
withDatabase();

let a: string, b: string;
let admin: Admin;
beforeAll(async () => {
  [a, b] = [await addMember("A"), await addMember("B")];
  admin = { kind: "admin", id: await addMember("Admin") };
  await points.addScoreAction(SERVER, { key: "event_attendance", points: 25, description: "Come to an event" });
  await points.addScoreAction(SERVER, { key: "strava_connect", points: 10, description: "Link Strava" });
  await points.addScoreAction(SERVER, { key: "switched_off", points: 10, description: "", is_active: false });
  await points.addScoreAction(SERVER, { key: "admin_adjustment", points: 0, description: "By hand" });
});

const codeOf = async (event: string) => {
  await query(`INSERT INTO event_checkin_tokens (event_id) VALUES (?)`, event);
  return (await query<{ token: string }>(`SELECT token FROM event_checkin_tokens WHERE event_id = ?`, event))[0].token;
};

describe("check-in with the QR code", () => {
  it("works once, on the days of the event in Berlin", async () => {
    const event = await addEvent(0, { event_date: "2027-03-27", end_date: "2027-03-28" });
    const code = await codeOf(event);
    const at = (time: string, who = a) => points.checkInWithToken(member(who), code, new Date(time));
    // The clocks change in the night to the 28th: midnight is 23:00 UTC before and 22:00 UTC after.
    expect((await at("2027-03-26T22:59:00Z")).status).toBe("not_started");
    expect((await at("2027-03-28T22:01:00Z")).status).toBe("event_ended");
    expect((await points.eventForCheckin(member(a), code, new Date("2027-03-26T22:59:00Z")))?.window_status).toBe("not_started");
    expect((await points.eventForCheckin(member(a), code, new Date("2027-03-28T21:59:00Z")))?.window_status).toBe("active");
    expect(await at("2027-03-26T23:01:00Z")).toMatchObject({ status: "checked_in", points: 25, event: { title: "Test event" } });
    expect((await at("2027-03-28T21:59:00Z")).status).toBe("already_checked_in");
    expect((await at("2027-03-28T21:59:00Z", b)).status).toBe("checked_in");
    expect(await points.totalPoints(member(a), a)).toBe(25);
  });

  it("counts once when the same member scans many times at once", async () => {
    const who = await addMember("Fast");
    const code = await codeOf(await addEvent(0));
    const results = await Promise.all(Array.from({ length: 20 }, () => points.checkInWithToken(member(who), code)));
    expect(results.filter((r) => r.status === "checked_in")).toHaveLength(1);
    expect(await points.totalPoints(member(who), who)).toBe(25);
  });

  it("knows no switched-off or invented codes and no login without a profile", async () => {
    const code = await codeOf(await addEvent(0));
    expect((await points.checkInWithToken(member(crypto.randomUUID()), code)).status).toBe("no_profile");
    await query(`UPDATE event_checkin_tokens SET is_active = 0 WHERE token = ?`, code);
    expect((await points.checkInWithToken(member(a), code)).status).toBe("invalid_token");
    expect((await points.checkInWithToken(member(a), crypto.randomUUID())).status).toBe("invalid_token");
    expect(await points.eventForCheckin(member(a), code)).toBeNull();
  });
});

describe("check-in by hand", () => {
  it("records the admin, works afterwards, and can be taken back with its points", async () => {
    const [today, past, later] = [await addEvent(0), await addEvent(-3, { is_past: 1 }), await addEvent(5)];
    const who = await addMember("Hand");
    expect(await points.adminCheckIn(admin, later, who)).toEqual({ status: "not_started" });
    expect(await points.adminCheckIn(admin, today, who)).toEqual({ status: "checked_in", points: 25 });
    expect(await query(`SELECT created_by, points FROM score_entries WHERE event_id = ?`, today)).toEqual([{ created_by: admin.id, points: 25 }]);
    expect(await query(`SELECT checked_in_by FROM event_attendance WHERE event_id = ?`, today)).toEqual([{ checked_in_by: admin.id }]);
    expect(await points.adminCheckIn(admin, today, who)).toEqual({ status: "already_checked_in" });
    expect((await points.adminCheckIn(admin, past, who)).status).toBe("checked_in");
    expect((await participantCounts(admin, [today]))[0]).toEqual({ event_id: today, capacity: null, registered: 0, waitlisted: 0, checked_in: 1 });
    expect(await points.adminUndoCheckIn(admin, today, who)).toEqual({ status: "undone", points_removed: 25 });
    expect(await points.adminUndoCheckIn(admin, today, who)).toEqual({ status: "not_checked_in" });
    expect(await points.totalPoints(admin, who)).toBe(25);
    expect(await points.adminCheckIn(admin, crypto.randomUUID(), who)).toEqual({ status: "not_found" });
    expect(await points.adminCheckIn(admin, today, crypto.randomUUID())).toEqual({ status: "no_profile" });
  });

  it("keeps the points of deleted events", async () => {
    const who = await addMember("Kept");
    const events = [await addEvent(-5, { is_past: 1 }), await addEvent(-6, { is_past: 1 })];
    for (const event of events) await points.adminCheckIn(admin, event, who);
    for (const event of events) expect(await deleteEvent(admin, event)).toBe(true);
    expect(await points.totalPoints(admin, who)).toBe(50);
  });
});

describe("points", () => {
  it("adjusts by hand, with a reason", async () => {
    const who = await addMember("Adjusted");
    expect(await points.adminAdjustPoints(admin, who, 7, " Water station ")).toMatchObject({ status: "adjusted", points: 7 });
    expect(await points.adminAdjustPoints(admin, who, -2, "Correction")).toMatchObject({ status: "adjusted" });
    expect(await points.totalPoints(admin, who)).toBe(5);
    expect(await query(`SELECT note, created_by FROM score_entries WHERE profile_id = ? AND points = 7`, who)).toEqual([
      { note: "Water station", created_by: admin.id },
    ]);
    expect((await points.adminAdjustPoints(admin, who, 0, "x")).status).toBe("invalid_points");
    expect((await points.adminAdjustPoints(admin, who, 10_001, "x")).status).toBe("invalid_points");
    expect((await points.adminAdjustPoints(admin, who, 3, "  ")).status).toBe("invalid_note");
    expect((await points.adminAdjustPoints(admin, who, 3, "ü".repeat(301))).status).toBe("invalid_note");
    expect((await points.adminAdjustPoints(admin, crypto.randomUUID(), 3, "x")).status).toBe("no_profile");
  });

  it("counts one-time actions once, and none that is off or unknown", async () => {
    const who = await addMember("Once");
    await Promise.all(Array.from({ length: 5 }, () => points.awardOnce(SERVER, who, "strava_connect")));
    await points.awardOnce(SERVER, who, "switched_off");
    await points.awardOnce(SERVER, who, "unknown");
    expect(await points.totalPoints(SERVER, who)).toBe(10);
    await expect(query(`INSERT INTO score_entries (profile_id, action_key, points) VALUES (?, 'zz', 1)`, who)).rejects.toThrow(/FOREIGN KEY/);
    await expect(points.updateScoreAction(admin, "admin_adjustment", { points: 5 })).rejects.toThrow(/CHECK/);
  });

  it("shows first names of members who agreed, best first, with umlauts in order", async () => {
    for (const [name, hidden] of [["Zoe", 0], ["Özlem", 0], ["Anna", 0], ["Hidden", 1], ["", 0]] as const) {
      const id = await addMember(name);
      await query(`UPDATE profiles SET leaderboard_opt_out = ? WHERE id = ?`, hidden, id);
      await points.adminAdjustPoints(admin, id, 1000, "x");
    }
    const top = (await points.leaderboard()).filter((row) => row.total_points === 1000);
    expect(top.map((row) => row.first_name)).toEqual(["Anna", "Özlem", "Zoe", null]);
    expect(Object.keys(top[0]).sort()).toEqual(["avatar_url", "events_attended", "first_name", "total_points"]);
    expect(await points.leaderboard(0)).toHaveLength(1);
    const stats = await points.communityStats();
    const [{ n }] = await query<{ n: number }>(`SELECT count(*) AS n FROM profiles`);
    expect(stats.members).toBe(n - 1);
    expect(stats.total_checkins).toBeGreaterThan(0);
  });

  it("shows a member only their own", async () => {
    await expect(points.totalPoints(member(b), a)).rejects.toThrow("Not allowed");
    for (const who of [member(a), null] as unknown as Admin[]) {
      await expect(points.adminCheckIn(who, "x", a)).rejects.toThrow("Not allowed");
      await expect(points.adminUndoCheckIn(who, "x", a)).rejects.toThrow("Not allowed");
      await expect(points.adminAdjustPoints(who, a, 5, "x")).rejects.toThrow("Not allowed");
      await expect(points.awardOnce(who as never, a, "strava_connect")).rejects.toThrow("Not allowed");
      await expect(points.updateScoreAction(who, "strava_connect", { points: 1 })).rejects.toThrow("Not allowed");
    }
  });
});
