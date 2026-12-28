import { beforeEach, expect, it, vi } from "vitest";

import { member, SERVER } from "@/db/access";
import { outbox } from "@/db/mail";
import { cancelRegistration, registerForEvent } from "@/db/registrations";
import { setSwitch } from "@/db/switches";
import { notifyPromotions, sendEventReminders } from "@/lib/event-emails";

import { addEvent, addMember, query, withDatabase } from "../helpers/db";

withDatabase();

const calls: string[] = [];
beforeEach(() => {
  process.env.RESEND_API_KEY = "re_test";
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: unknown) => {
    calls.push(new URL(String(url)).pathname);
    return Response.json({ data: [{ id: "real" }] });
  });
});

it("while mail is off, the mail to somebody who moves up stays in the outbox and is never sent later", async () => {
  const event = await addEvent(10, { capacity: 1, title: "Full run" });
  const [first, second] = [await addMember("First"), await addMember("Second", { email: "second@example.test" })];
  await registerForEvent(member(first), event);
  expect(await registerForEvent(member(second), event)).toMatchObject({ status: "waitlisted", position: 1 });
  expect(await cancelRegistration(member(first), event)).toEqual({ status: "unregistered", promoted: 1 });

  expect(await notifyPromotions(event)).toBe(1);
  expect(await outbox(SERVER)).toMatchObject([{ recipients: ["second@example.test"], subject: "You're in: Full run" }]);
  expect(calls).toEqual([]);

  await setSwitch(SERVER, "mail", true);
  expect(await notifyPromotions(event)).toBe(0);
  expect(calls).toEqual([]);

  // What happens from now on goes out.
  await query(`UPDATE events SET event_date = ? WHERE id = ?`, "2026-03-29", event);
  expect((await sendEventReminders(new Date("2026-03-28T16:00:00Z"))).sent).toBe(1);
  expect(calls).toEqual(["/emails/batch"]);
  expect(await outbox(SERVER)).toHaveLength(1);
});
