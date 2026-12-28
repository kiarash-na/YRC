import { beforeAll, describe, expect, it } from "vitest";

import { member, SERVER, type Admin } from "@/db/access";
import * as places from "@/db/registrations";
import { updateEvent } from "@/db/events";

import { addEvent, addMember, query, withDatabase } from "../helpers/db";

// Ports supabase/tests/participants.test.sql and strava-joins.test.sql, and
// proves what the row lock of the old database used to guarantee.
withDatabase();

let a: string, b: string, c: string;
let admin: Admin;
beforeAll(async () => {
  [a, b, c] = [await addMember("A"), await addMember("B"), await addMember("C")];
  admin = { kind: "admin", id: await addMember("Admin") };
});

const rowOf = async (event: string, profile: string) =>
  (await query<{ status: string; promoted_at: string | null; promotion_notified_at: string | null; added_by: string | null; via_strava: number }>(
    `SELECT * FROM event_registrations WHERE event_id = ? AND profile_id = ?`, event, profile))[0];
const placeOf = async (event: string, profile: string) => (await places.myRegistrations(member(profile), [event]))[0]?.waitlist_position ?? null;
const counts = async (event: string) => (await places.eventAvailability([event]))[0];

describe("members", () => {
  it("fills the place, then the waitlist, and moves up in order", async () => {
    const event = await addEvent(10, { capacity: 1 });
    expect(await places.registerForEvent(member(a), event)).toEqual({ status: "registered", position: null, promoted: 0 });
    expect(await places.registerForEvent(member(b), event)).toEqual({ status: "waitlisted", position: 1, promoted: 0 });
    expect(await places.registerForEvent(member(b), event)).toEqual({ status: "waitlisted", position: 1, promoted: 0 });
    expect(await places.registerForEvent(member(c), event)).toMatchObject({ status: "waitlisted", position: 2 });
    expect(await placeOf(event, c)).toBe(2);
    expect(await counts(event)).toEqual({ event_id: event, capacity: 1, confirmed: 1, waitlisted: 2 });

    expect(await places.cancelRegistration(member(a), event)).toEqual({ status: "unregistered", promoted: 1 });
    expect(await rowOf(event, b)).toMatchObject({ status: "confirmed", promoted_at: expect.any(String), promotion_notified_at: null });
    expect(await placeOf(event, c)).toBe(1);
    // Leaving the waitlist frees no place; cancelling nothing is fine.
    expect(await places.cancelRegistration(member(c), event)).toEqual({ status: "unregistered", promoted: 0 });
    expect(await places.cancelRegistration(member(c), event)).toEqual({ status: "unregistered", promoted: 0 });
  });

  it("is closed once the event is over, by its flag or by the Berlin day", async () => {
    const flagged = await addEvent(3, { is_past: 1 });
    expect(await places.registerForEvent(member(a), flagged)).toEqual({ status: "closed" });
    expect(await places.cancelRegistration(member(a), flagged)).toEqual({ status: "closed" });
    expect(await places.registerForEvent(member(a), crypto.randomUUID())).toEqual({ status: "closed" });
    // 22:30 UTC in summer and 23:30 UTC in winter are already the next day in Berlin.
    for (const [day, open, over] of [
      ["2027-06-10", "2027-06-10T21:59:00Z", "2027-06-10T22:01:00Z"],
      ["2027-01-10", "2027-01-10T22:59:00Z", "2027-01-10T23:01:00Z"],
      ["2027-03-28", "2027-03-28T21:59:00Z", "2027-03-28T22:01:00Z"],
      ["2027-10-31", "2027-10-31T22:59:00Z", "2027-10-31T23:01:00Z"],
    ]) {
      const event = await addEvent(0, { event_date: day });
      expect((await places.registerForEvent(member(a), event, new Date(over))).status, day).toBe("closed");
      expect((await places.registerForEvent(member(a), event, new Date(open))).status, day).toBe("registered");
      expect((await places.cancelRegistration(member(a), event, new Date(over))).status, day).toBe("closed");
    }
  });

  it("knows a login without a profile", async () => {
    const event = await addEvent(10, { capacity: 1 });
    expect(await places.registerForEvent(member(crypto.randomUUID()), event)).toEqual({ status: "no_profile" });
  });

  it("gives a freed place to the waitlist before a newcomer", async () => {
    const event = await addEvent(10, { capacity: 1 });
    await places.registerForEvent(member(a), event);
    await places.registerForEvent(member(b), event);
    // Written past updateEvent, which would move people up by itself.
    await query(`UPDATE events SET capacity = 2 WHERE id = ?`, event);
    expect(await places.registerForEvent(member(c), event)).toEqual({ status: "waitlisted", position: 1, promoted: 1 });
    expect((await rowOf(event, b)).status).toBe("confirmed");
  });
});

describe("many at once", () => {
  it("gives one place to one of 50, and keeps every place in the queue unique", async () => {
    const event = await addEvent(10, { capacity: 1 });
    const people = await Promise.all(Array.from({ length: 50 }, (_, i) => addMember(`M${i}`)));
    const results = await Promise.all(people.map((id) => places.registerForEvent(member(id), event)));
    expect(results.filter((r) => r.status === "registered")).toHaveLength(1);
    const positions = results.flatMap((r) => ("position" in r && r.position ? [r.position] : [])).sort((x, y) => x - y);
    expect(positions).toEqual(Array.from({ length: 49 }, (_, i) => i + 1));
    const times = await query<{ created_at: string }>(`SELECT created_at FROM event_registrations WHERE event_id = ?`, event);
    expect(new Set(times.map((t) => t.created_at)).size).toBe(50);

    // Everybody signs up or cancels at the same time: never more than one place, never one left free.
    await Promise.all(
      people.map((id, i) => (i % 2 ? places.cancelRegistration(member(id), event) : places.registerForEvent(member(id), event))),
    );
    expect(await counts(event)).toMatchObject({ confirmed: 1, waitlisted: 24 });

    // One after the other moves up in the order of the queue.
    const queue = await query<{ profile_id: string }>(
      `SELECT profile_id FROM event_registrations WHERE event_id = ? ORDER BY status = 'waitlisted', created_at, id`, event);
    for (let i = 0; i < 5; i++) {
      await places.cancelRegistration(member(queue[i].profile_id), event);
      expect((await rowOf(event, queue[i + 1].profile_id)).status).toBe("confirmed");
    }
  });

  it("keeps the order of two sign-ups in the same moment, also after a copied row with microseconds", async () => {
    const event = await addEvent(10, { capacity: 1 });
    await query(
      `INSERT INTO event_registrations (event_id, profile_id, created_at) VALUES (?, ?, '2999-12-31T23:59:59.999999Z')`, event, a);
    await places.registerForEvent(member(b), event);
    await places.registerForEvent(member(c), event);
    const rows = await query<{ profile_id: string; created_at: string }>(
      `SELECT profile_id, created_at FROM event_registrations WHERE event_id = ? ORDER BY created_at`, event);
    expect(rows).toEqual([
      { profile_id: a, created_at: "2999-12-31T23:59:59.999999Z" },
      { profile_id: b, created_at: "3000-01-01T00:00:00.000000Z" },
      { profile_id: c, created_at: "3000-01-01T00:00:00.000001Z" },
    ]);
  });

  it("changes the capacity in the middle of sign-ups without overbooking", async () => {
    const event = await addEvent(10, { capacity: 3 });
    const people = await Promise.all(Array.from({ length: 20 }, (_, i) => addMember(`N${i}`)));
    await Promise.all([
      ...people.map((id) => places.registerForEvent(member(id), event)),
      updateEvent(SERVER, event, { capacity: 7 }),
    ]);
    expect(await counts(event)).toMatchObject({ capacity: 7, confirmed: 7, waitlisted: 13 });
  });
});

describe("admins", () => {
  it("adds, confirms over capacity, removes and moves up", async () => {
    const event = await addEvent(10, { capacity: 1 });
    await places.registerForEvent(member(b), event);
    await places.registerForEvent(member(c), event);
    expect(await places.adminRegisterMember(admin, event, a)).toMatchObject({ status: "registered", registration_status: "waitlisted", position: 2 });
    expect(await places.adminRegisterMember(admin, event, a)).toEqual({ status: "already_registered", registration_status: "waitlisted" });
    expect(await places.adminSetRegistrationStatus(admin, event, a, "confirmed")).toMatchObject({ status: "updated" });
    expect(await rowOf(event, a)).toMatchObject({ status: "confirmed", added_by: admin.id, promoted_at: expect.any(String) });
    expect((await counts(event)).confirmed).toBe(2);
    // Still full, so nobody moves up.
    expect(await places.adminCancelRegistration(admin, event, b)).toEqual({ status: "cancelled", promoted: 0 });
    expect(await places.adminCancelRegistration(admin, event, b)).toEqual({ status: "not_registered" });
    expect(await updateEvent(admin, event, { title: "Same places" })).toEqual({ found: true, promoted: 0 });
    expect(await updateEvent(admin, event, { capacity: 5 })).toEqual({ found: true, promoted: 1 });
    expect(await places.promoteWaitlist(admin, event)).toBe(0);
    expect(await counts(event)).toMatchObject({ confirmed: 2, waitlisted: 0 });
  });

  it("moves somebody to the end of the waitlist, or says why not", async () => {
    const event = await addEvent(12, { capacity: 1 });
    await places.adminRegisterMember(admin, event, a);
    await places.adminRegisterMember(admin, event, b, true);
    await places.adminRegisterMember(admin, event, c);
    expect(await places.adminSetRegistrationStatus(admin, event, a, "waitlisted")).toEqual({
      status: "updated", registration_status: "waitlisted", promoted: 0 });
    expect([await placeOf(event, c), await placeOf(event, a)]).toEqual([1, 2]);
    expect(await places.adminSetRegistrationStatus(admin, event, b, "waitlisted")).toMatchObject({ status: "updated", promoted: 1 });
    expect(await rowOf(event, c)).toMatchObject({ status: "confirmed", promoted_at: expect.any(String) });
    expect([await placeOf(event, a), await placeOf(event, b)]).toEqual([1, 2]);
    expect(await places.adminSetRegistrationStatus(admin, event, b, "waitlisted")).toMatchObject({ status: "updated", promoted: 0 });
    expect([await placeOf(event, a), await placeOf(event, b)]).toEqual([1, 2]);

    await updateEvent(admin, event, { capacity: 5 });
    expect(await places.adminSetRegistrationStatus(admin, event, c, "waitlisted")).toEqual({ status: "has_room" });
    expect((await rowOf(event, c)).status).toBe("confirmed");

    const open = await addEvent(12);
    await places.adminRegisterMember(admin, open, a);
    expect(await places.adminSetRegistrationStatus(admin, open, a, "waitlisted")).toEqual({ status: "unlimited" });
    expect((await rowOf(open, a)).status).toBe("confirmed");
    expect(await places.adminSetRegistrationStatus(admin, open, b, "confirmed")).toEqual({ status: "not_registered" });
    expect(await places.adminSetRegistrationStatus(admin, open, a, "gone")).toEqual({ status: "invalid" });
  });

  it("says when event or member is missing, and never adds to a past event", async () => {
    const event = await addEvent(10);
    expect(await places.adminRegisterMember(admin, crypto.randomUUID(), a)).toEqual({ status: "not_found" });
    expect(await places.adminRegisterMember(admin, event, crypto.randomUUID())).toEqual({ status: "no_profile" });
    expect(await places.adminRegisterMember(admin, await addEvent(-3, { is_past: 1 }), a, true)).toEqual({ status: "closed" });
  });

  it("a new day needs a new reminder, a new title doesn't", async () => {
    const event = await addEvent(12);
    for (const id of [a, b, c]) await places.adminRegisterMember(admin, event, id);
    await query(`UPDATE event_registrations SET reminder_sent_at = '2026-12-01T00:00:00.000000Z' WHERE event_id = ?`, event);
    const sent = async () => (await query(`SELECT id FROM event_registrations WHERE event_id = ? AND reminder_sent_at IS NOT NULL`, event)).length;
    await updateEvent(admin, event, { title: "Renamed" });
    expect(await sent()).toBe(3);
    await updateEvent(admin, event, { event_date: "2099-01-01" });
    expect(await sent()).toBe(0);
  });

  it("refuses everybody else", async () => {
    const event = await addEvent(10);
    for (const who of [member(a), null, undefined] as unknown as Admin[]) {
      await expect(places.adminRegisterMember(who, event, a)).rejects.toThrow("Not allowed");
      await expect(places.adminCancelRegistration(who, event, a)).rejects.toThrow("Not allowed");
      await expect(places.adminSetRegistrationStatus(who, event, a, "confirmed")).rejects.toThrow("Not allowed");
      await expect(places.promoteWaitlist(who, event)).rejects.toThrow("Not allowed");
      await expect(places.participantCounts(who)).rejects.toThrow("Not allowed");
      await expect(places.applyStravaJoin(who as never, a, event, true)).rejects.toThrow("Not allowed");
    }
    await expect(places.applyStravaJoin(admin as never, a, event, true)).rejects.toThrow("Not allowed");
  });
});

describe("joins on Strava", () => {
  it("follows changes on Strava, and leaves what was done here alone", async () => {
    const [x, y] = [await addMember("X"), await addMember("Y")];
    const event = await addEvent(10);
    const says = (who: string, joined: boolean, where = event) => places.applyStravaJoin(SERVER, who, where, joined);
    expect(await says(x, true)).toEqual({ status: "not_enabled" });
    await query(`INSERT INTO strava_join_sync (profile_id) VALUES (?), (?)`, x, y);

    expect(await says(x, true)).toEqual({ status: "registered", position: null, promoted: 0 });
    expect(await rowOf(event, x)).toMatchObject({ via_strava: 1, status: "confirmed" });
    expect(await says(x, true)).toEqual({ status: "unchanged" });
    // Cancelled here while still joined there: stays cancelled.
    await places.cancelRegistration(member(x), event);
    expect(await says(x, true)).toEqual({ status: "unchanged" });
    expect(await rowOf(event, x)).toBeUndefined();
    expect(await says(x, false)).toEqual({ status: "left" });
    expect(await says(x, true)).toMatchObject({ status: "registered" });
    expect(await says(x, false)).toEqual({ status: "cancelled", promoted: 0 });
    expect(await rowOf(event, x)).toBeUndefined();
    expect(await says(x, false)).toEqual({ status: "unchanged" });

    // Signed up here first: leaving there changes nothing.
    await places.registerForEvent(member(y), event);
    expect(await says(y, true)).toEqual({ status: "already_registered" });
    expect(await says(y, false)).toEqual({ status: "left" });
    expect(await rowOf(event, y)).toMatchObject({ via_strava: 0 });

    const full = await addEvent(10, { capacity: 1 });
    expect(await says(x, true, full)).toMatchObject({ status: "registered" });
    expect(await says(y, true, full)).toEqual({ status: "waitlisted", position: 1, promoted: 0 });
    expect(await says(x, false, full)).toEqual({ status: "cancelled", promoted: 1 });
    expect((await rowOf(full, y)).status).toBe("confirmed");

    expect(await says(x, true, await addEvent(-3, { is_past: 1 }))).toEqual({ status: "closed" });
  });
});
