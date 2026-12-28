import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SERVER } from "@/db/access";
import { outbox } from "@/db/mail";
import { setSwitch } from "@/db/switches";
import { mailWorks, resend, resendCall } from "@/lib/resend";

import { query, withDatabase } from "../helpers/db";

withDatabase();

const calls: string[] = [];
beforeEach(async () => {
  calls.length = 0;
  process.env.RESEND_API_KEY = "re_test";
  await query(`DELETE FROM site_switches`);
  await query(`DELETE FROM mail_outbox`);
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${new URL(String(url)).pathname}`);
    return Response.json({ id: "real", data: [{ id: "real" }] });
  });
});
afterEach(() => {
  delete process.env.RESEND_API_KEY;
});

const mail = (to: string) => ({ from: "a@example.test", to, subject: "Hello", text: "Hi" });
const everything = async () => {
  const client = resend("test");
  await client.emails.send(mail("one@example.test"));
  await client.batch.send([mail("two@example.test"), mail("three@example.test")], { idempotencyKey: "k" });
  await client.inboxes.drafts.create({ emailAddress: "info@example.test", to: ["four@example.test"], subject: "Draft", text: "x" });
  await client.contacts.create({ email: "five@example.test" });
  await client.contacts.update({ email: "five@example.test", unsubscribed: true });
  await client.contacts.remove({ email: "five@example.test" });
  await client.segments.create({ name: "x" });
  await client.webhooks.create({ endpoint: "https://example.test", events: ["email.received"] });
  await client.broadcasts.create({ segmentId: "s", from: "a@example.test", subject: "News", html: "x" });
  await client.broadcasts.send("b");
  await client.inboxes.threads.update({ emailAddress: "info@example.test", threadId: "t", read: true });
  await client.inboxes.threads.remove({ emailAddress: "info@example.test", threadId: "t" });
  await client.inboxes.list();
};

it("sends no request at all with both switches off, and keeps the mails", async () => {
  await everything();
  expect(calls).toEqual([]);
  expect((await outbox(SERVER)).map((row) => row.recipients[0]).sort()).toEqual([
    "four@example.test",
    "one@example.test",
    "three@example.test",
    "two@example.test",
  ]);
});

it("mail alone sends mails and reads, but changes nothing else", async () => {
  await setSwitch(SERVER, "mail", true);
  await everything();
  expect(calls).toEqual(["POST /emails", "POST /emails/batch", "POST /inboxes/info%40example.test/drafts", "GET /inboxes"]);
  expect(await outbox(SERVER)).toHaveLength(0);
});

it("resend_writes alone changes things, but no mail and no broadcast leaves", async () => {
  await setSwitch(SERVER, "resend_writes", true);
  await everything();
  expect(calls.filter((call) => /emails|drafts|send$/.test(call))).toEqual([]);
  expect(calls).toContain("POST /contacts");
  expect(await outbox(SERVER)).toHaveLength(4);
});

it("both on: everything goes out, and nothing old with it", async () => {
  await everything();
  await setSwitch(SERVER, "mail", true);
  await setSwitch(SERVER, "resend_writes", true);
  expect(calls).toEqual([]);
  await everything();
  expect(calls).toHaveLength(13);
});

it("works without a key as long as mails are kept here", async () => {
  delete process.env.RESEND_API_KEY;
  expect(await mailWorks()).toBe(true);
  await setSwitch(SERVER, "mail", true);
  expect(await mailWorks()).toBe(false);
  expect((await resend("test").emails.send(mail("one@example.test"))).error?.message).toContain("RESEND_API_KEY");
  expect(calls).toEqual([]);
});

it("knows the calls of a mailbox", () => {
  expect(resendCall("POST", "/inboxes/a/threads/t/emails/e/reply")).toBe("mail");
  expect(resendCall("POST", "/inboxes/a/threads/t/emails/e/forward")).toBe("mail");
  expect(resendCall("POST", "/inboxes/a/drafts/d/send")).toBe("mail");
  expect(resendCall("DELETE", "/inboxes/a/threads/t")).toBe("write");
  expect(resendCall("POST", "/broadcasts/b/cancel")).toBe("write");
});
