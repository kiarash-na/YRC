import { beforeEach, expect, it, vi } from "vitest";

import { addMember, addEvent, query, withDatabase } from "../helpers/db";

/** What the admin's forms promise beyond src/db/: days that exist, and the waitlist after a change or a delete. */

const me = vi.hoisted(() => ({ id: "" }));
const notifyPromotions = vi.hoisted(() => vi.fn(async () => 0));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/event-emails", () => ({ notifyPromotions }));
vi.mock("@/lib/admin", () => ({
  requireAdmin: async () => ({ user: { id: me.id }, admin: { kind: "admin", id: me.id }, seat: { id: "s" } }),
}));

const { updateEvent, createEvent } = await import("@/lib/actions/admin");
const { deleteMember, setMemberBlocked } = await import("@/lib/actions/members-admin");

withDatabase();
beforeEach(async () => {
  me.id = await addMember("Admin");
  notifyPromotions.mockClear();
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    slug: "run", title: "Run", excerpt: "x", cover: "/x.jpg", location: "Park", city: "Berlin", category: "social", event_date: "2099-05-01", ...fields,
  })) data.set(key, value);
  return data;
};
const status = async (event: string, member: string) =>
  (await query<{ status: string }>(`SELECT status FROM event_registrations WHERE event_id = ? AND profile_id = ?`, event, member))[0]?.status;

it("refuses a day that doesn't exist, when creating and when saving", async () => {
  expect(await createEvent(form({ event_date: "2099-02-30" }))).toEqual({ ok: false, error: "Couldn't create the event. 2099-02-30 isn't a day in the calendar." });
  const event = await addEvent(5);
  expect(await updateEvent(event, form({ end_date: "2099-06-31" }))).toEqual({ ok: false, error: "Couldn't save the event. 2099-06-31 isn't a day in the calendar." });
  expect(await query(`SELECT 1 FROM events WHERE event_date LIKE '2099%'`)).toEqual([]);
});

it("more places move the waitlist up, also in the copied weeks, with one round of mails", async () => {
  const [week1, week2] = [await addEvent(5, { capacity: 1 }), await addEvent(12, { capacity: 1 })];
  await query(`UPDATE events SET recurrence = 'weekly', series_slug = 'run' WHERE id IN (?, ?)`, week1, week2);
  const [first, second] = [await addMember("First"), await addMember("Second")];
  for (const event of [week1, week2]) {
    await query(`INSERT INTO event_registrations (event_id, profile_id) VALUES (?, ?)`, event, first);
    await query(`INSERT INTO event_registrations (event_id, profile_id, status) VALUES (?, ?, 'waitlisted')`, event, second);
  }
  const [{ event_date: day }] = await query<{ event_date: string }>(`SELECT event_date FROM events WHERE id = ?`, week1);
  const answer = await updateEvent(week1, form({ event_date: day, capacity: "2", recurrence: "weekly", apply_to_following: "on" }));
  expect(answer).toMatchObject({ ok: true });
  expect([await status(week1, second), await status(week2, second)]).toEqual(["confirmed", "confirmed"]);
  expect(notifyPromotions).toHaveBeenCalledTimes(1);
});

it("a deleted member's place goes to the waitlist; one's own account and seats are safe", async () => {
  const event = await addEvent(5, { capacity: 1 });
  const [gone, next, holder] = [await addMember("Gone"), await addMember("Next"), await addMember("Holder", { email: "holder@example.test" })];
  await query(`INSERT INTO event_registrations (event_id, profile_id) VALUES (?, ?)`, event, gone);
  await query(`INSERT INTO event_registrations (event_id, profile_id, status) VALUES (?, ?, 'waitlisted')`, event, next);
  await query(`INSERT INTO admins (email) VALUES ('holder@example.test')`);

  const nameOf = async (id: string) =>
    (await query<{ name: string }>(`SELECT trim(first_name || ' ' || last_name) AS name FROM profiles WHERE id = ?`, id))[0].name;
  expect(await deleteMember(gone, await nameOf(gone))).toMatchObject({ ok: true });
  expect(await status(event, next)).toBe("confirmed");
  expect(notifyPromotions).toHaveBeenCalledWith(event);

  const seat = { ok: false, error: "This member holds an admin seat. Remove the seat under Admins first." };
  expect(await deleteMember(holder, await nameOf(holder))).toEqual(seat);
  expect(await setMemberBlocked(holder, true)).toEqual(seat);
  expect(await deleteMember(me.id, await nameOf(me.id))).toMatchObject({ ok: false });
  expect(await setMemberBlocked(me.id, true)).toMatchObject({ ok: false });
  expect(await query(`SELECT 1 FROM "user" WHERE id IN (?, ?) AND banned_until IS NULL`, holder, me.id)).toHaveLength(2);
});
