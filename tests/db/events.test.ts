import { beforeAll, describe, expect, it } from "vitest";

import { member, SERVER, type Admin } from "@/db/access";
import * as events from "@/db/events";
import { adminRegisterMember } from "@/db/registrations";
import { addDays, berlinDay, dbTime } from "@/db/time";

import { addEvent, addMember, query, withDatabase } from "../helpers/db";

withDatabase();

let admin: Admin;
beforeAll(async () => {
  admin = { kind: "admin", id: await addMember("Admin") };
});

const base = { title: "Sunday Run", excerpt: "x", cover: "/x.jpg", location: "L", city: "C", category: "long-run" };
const weeks = (series: string) =>
  query<{ id: string; slug: string; event_date: string; is_past: number; title: string; capacity: number | null }>(
    `SELECT * FROM events WHERE series_slug = ? ORDER BY event_date`, series);

describe("time", () => {
  it("has one form, and keeps every decimal Postgres had", () => {
    expect(dbTime("2026-12-01T10:00:00.123456+00:00")).toBe("2026-12-01T10:00:00.123456Z");
    expect(dbTime("2026-12-01 10:00:00.12+00")).toBe("2026-12-01T10:00:00.120000Z");
    expect(dbTime("2026-12-01T10:00:00Z")).toBe("2026-12-01T10:00:00.000000Z");
    expect(dbTime("2026-12-01T12:00:00+02:00")).toBe("2026-12-01T10:00:00.000000Z");
    expect(dbTime(new Date("2026-12-01T10:00:00.5Z"))).toBe("2026-12-01T10:00:00.500000Z");
    expect(() => dbTime("soon")).toThrow();
    expect([addDays("2027-03-25", 7), addDays("2026-12-28", 7), addDays("2028-02-28", 1)]).toEqual(["2027-04-01", "2027-01-04", "2028-02-29"]);
  });

  it("is refused by the tables in any other form", async () => {
    const event = await addEvent(3);
    await expect(query(`UPDATE events SET created_at = '2026-12-01T10:00:00.123Z' WHERE id = ?`, event)).rejects.toThrow(/CHECK/);
    await expect(query(`UPDATE events SET event_date = '1.12.2026' WHERE id = ?`, event)).rejects.toThrow(/CHECK/);
    await expect(query(`UPDATE events SET start_time = '18:30' WHERE id = ?`, event)).rejects.toThrow(/CHECK/);
  });
});

describe("events", () => {
  it("makes an event with its QR code, and gives back what a form wrote", async () => {
    const made = await events.createEvent(admin, {
      ...base, slug: "one", event_date: "2099-05-01", start_time: "18:30", distance_km: 10.126, gallery: [{ src: "/a.jpg", type: "image" }],
      route_line: [[11.5, 48.1], [11.6, 48.2]], capacity: 12, is_past: false,
    });
    const event = await events.getEvent({ slug: "one" });
    expect(event).toMatchObject({
      id: made.id, start_time: "18:30:00", distance_km: 10.13, is_past: false, recurrence: null, series_slug: null, body: "",
      gallery: [{ src: "/a.jpg", type: "image" }], route_line: [[11.5, 48.1], [11.6, 48.2]], capacity: 12,
    });
    const codes = await events.checkinTokens(admin, made.id);
    expect(codes).toMatchObject([{ is_active: true }]);
    await events.setCheckinTokenActive(admin, codes[0].id, false);
    await events.addCheckinToken(admin, made.id);
    expect((await events.checkinTokens(admin, made.id)).map((c) => c.is_active).sort()).toEqual([false, true]);
    expect(await events.updateEvent(admin, made.id, { title: "New", route_line: null })).toEqual({ found: true, promoted: 0 });
    expect(await events.getEvent({ id: made.id })).toMatchObject({ title: "New", route_line: null });
    expect(await events.updateEvent(admin, crypto.randomUUID(), { title: "New" })).toMatchObject({ found: false });
  });

  it("refuses what the old checks refused, and names the check", async () => {
    const event = await addEvent(3);
    for (const [column, value] of [["duration_minutes", 4], ["distance_km", 0], ["elevation_gain_m", -1], ["capacity", 0], ["category", "party"]] as const) {
      await expect(events.updateEvent(admin, event, { [column]: value })).rejects.toThrow(`events_${column}_check`);
    }
    await expect(events.updateEvent(admin, event, { gallery: Array(41).fill({}) })).rejects.toThrow("events_gallery_check");
    await expect(events.updateEvent(admin, event, { slug: "one" })).rejects.toThrow(/UNIQUE constraint failed: events.slug/);
    await expect(events.updateEvent(admin, event, { id: "x" })).rejects.toThrow("Unknown column: id");
  });

  it("lists by day, over or not", async () => {
    const list = await events.listEvents({ past: false });
    expect(list.map((e) => e.event_date)).toEqual(list.map((e) => e.event_date).sort());
    expect(list[0]).not.toHaveProperty("body");
    expect((await events.listEvents({ slugs: ["one", "none"] })).map((e) => e.slug)).toEqual(["one"]);
    expect(await events.listEvents({ ids: [] })).toEqual([]);
    expect(await events.listEvents({ limit: 1, newestFirst: true })).toHaveLength(1);
  });

  it("is written by admins only", async () => {
    for (const who of [member(admin.id), null] as unknown as Admin[]) {
      await expect(events.createEvent(who, { ...base, slug: "no", event_date: "2099-01-01" })).rejects.toThrow("Not allowed");
      await expect(events.updateEvent(who, "x", { title: "x" })).rejects.toThrow("Not allowed");
      await expect(events.deleteEvent(who, "x")).rejects.toThrow("Not allowed");
      await expect(events.copyToFollowingWeeks(who, "x", ["title"])).rejects.toThrow("Not allowed");
      await expect(events.maintainEvents(who)).rejects.toThrow("Not allowed");
      await expect(events.checkinTokens(who, "x")).rejects.toThrow("Not allowed");
      await expect(events.addCheckinToken(who, "x")).rejects.toThrow("Not allowed");
      await expect(events.setCheckinTokenActive(who, "x", true)).rejects.toThrow("Not allowed");
      await expect(events.eventPeople(who, "x")).rejects.toThrow("Not allowed");
      await expect(events.recentCheckins(who)).rejects.toThrow("Not allowed");
      await expect(events.eventMessages(who, "x")).rejects.toThrow("Not allowed");
      await expect(events.dueEventMails(who, "reminder", [])).rejects.toThrow("Not allowed");
      await expect(events.markEventMails(who, "reminder", [])).rejects.toThrow("Not allowed");
      await expect(events.logEventMessage(who, {} as never)).rejects.toThrow("Not allowed");
    }
  });
});

describe("weekly series", () => {
  it("keeps six dates open, each a copy of the latest with its own code", async () => {
    // Across the change to summer time, and past midnight in Berlin.
    const now = new Date("2027-03-20T23:30:00Z");
    expect(berlinDay(now)).toBe("2027-03-21");
    await events.createEvent(admin, { ...base, slug: "sunday-20270321", event_date: "2027-03-21", end_date: "2027-03-22", recurrence: "weekly", capacity: 12, start_time: "09:00", body: "Text" });
    const run = await events.maintainEvents(SERVER, now);
    expect(run.opened).toHaveLength(5);
    const rows = await weeks("sunday");
    expect(rows.map((r) => [r.slug, r.event_date])).toEqual(
      ["2027-03-21", "2027-03-28", "2027-04-04", "2027-04-11", "2027-04-18", "2027-04-25"].map((d) => [`sunday-${d.replaceAll("-", "")}`, d]));
    expect(await events.getEvent({ slug: rows[5].slug })).toMatchObject({ end_date: "2027-04-26", capacity: 12, start_time: "09:00:00", body: "Text", recurrence: "weekly", is_past: false });
    for (const row of rows) expect(await events.checkinTokens(admin, row.id)).toHaveLength(1);

    // Twice at the same time changes nothing more.
    await Promise.all([events.maintainEvents(SERVER, now), events.maintainEvents(SERVER, now)]);
    expect(await weeks("sunday")).toHaveLength(6);

    // The first date is over once its last day is over in Berlin.
    expect((await events.maintainEvents(SERVER, new Date("2027-03-22T22:59:00Z"))).opened).toEqual([]);
    expect((await events.maintainEvents(SERVER, new Date("2027-03-22T23:01:00Z"))).opened).toEqual(["sunday-20270502"]);
    expect((await weeks("sunday"))[0].is_past).toBe(1);
  });

  it("carries an edit to the weeks after it, never to days, slugs or earlier weeks", async () => {
    const before = await weeks("sunday");
    const changed = await events.copyToFollowingWeeks(admin, before[2].id, ["title", "slug", "event_date", "id"]);
    expect(changed.map((r) => r.slug).sort()).toEqual(before.slice(3).map((r) => r.slug));
    await events.updateEvent(admin, before[2].id, { title: "Longer", capacity: 20 });
    await events.copyToFollowingWeeks(admin, before[2].id, ["title"]);
    const after = await weeks("sunday");
    expect(after.map((r) => r.title)).toEqual(before.map((_, i) => (i < 2 ? "Sunday Run" : "Longer")));
    expect(after.map((r) => r.capacity)).toEqual(before.map((_, i) => (i === 2 ? 20 : 12)));
    expect(after.map((r) => [r.slug, r.event_date])).toEqual(before.map((r) => [r.slug, r.event_date]));
  });

  it("ends when the latest date isn't weekly any more, and fills the gap after a break", async () => {
    const rows = await weeks("sunday");
    await events.updateEvent(admin, rows.at(-1)!.id, { recurrence: null });
    await events.maintainEvents(SERVER, new Date("2027-08-01T12:00:00Z"));
    expect(await weeks("sunday")).toHaveLength(rows.length);

    await events.createEvent(admin, { ...base, slug: "revived", event_date: "2027-06-01", recurrence: "weekly" });
    await events.maintainEvents(SERVER, new Date("2027-08-01T12:00:00Z"));
    const revived = await weeks("revived");
    expect(revived.filter((r) => !r.is_past).map((r) => r.event_date)).toEqual(
      ["2027-08-03", "2027-08-10", "2027-08-17", "2027-08-24", "2027-08-31", "2027-09-07"]);
    expect(revived.filter((r) => r.is_past)).toHaveLength(9);
    expect(revived[1].slug).toBe("revived-20270608");
  });
});

describe("mails about an event", () => {
  it("lists who still needs one, and marks each once", async () => {
    const event = await addEvent(1, { capacity: 1 });
    const [a, b] = [await addMember("A"), await addMember("B")];
    await adminRegisterMember(admin, event, a);
    await adminRegisterMember(admin, event, b);
    expect((await events.dueEventMails(SERVER, "reminder", [event])).map((r) => r.profile_id)).toEqual([a]);
    expect(await events.dueEventMails(SERVER, "promotion", [event])).toEqual([]);
    await query(`UPDATE event_registrations SET status = 'confirmed', promoted_at = '2026-12-01T00:00:00.000000Z' WHERE profile_id = ?`, b);
    const due = await events.dueEventMails(SERVER, "promotion", [event]);
    expect(due.map((r) => r.profile_id)).toEqual([b]);
    await events.markEventMails(SERVER, "promotion", due.map((r) => r.id));
    expect(await events.dueEventMails(SERVER, "promotion", [event])).toEqual([]);

    await events.logEventMessage(admin, { event_id: event, kind: "message", subject: "S", body: "B", audience: "all", recipients: 2, sent_by: "gone" });
    // The one who asks counts, whatever the row says.
    expect(await events.eventMessages(admin, event)).toMatchObject([{ subject: "S", sent_by: admin.id, recipients: 2 }]);
    const people = await events.eventPeople(admin, event);
    expect(people.registrations).toMatchObject([
      { profile_id: a, via_strava: false, added_by: admin.id, profiles: { first_name: "A" } },
      { profile_id: b, profiles: { first_name: "B" } },
    ]);
  });
});
