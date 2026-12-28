import { createHmac } from "node:crypto";

import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { SERVER } from "@/db/access";
import { outbox, saveMailSetting } from "@/db/mail";
import { setSwitch } from "@/db/switches";

import { addMember, query, withDatabase } from "../helpers/db";

/**
 * Resend tells the Worker about a new mail (/api/mail/webhook): only with a
 * right signature, once per mail, and never before the switch is on.
 */

withDatabase();

const SECRET = Buffer.from("an invented signing secret").toString("base64");
const calls: string[] = [];

function answer(path: string): unknown {
  if (path === "/webhooks") return { data: [{ id: "w1", status: "enabled", endpoint: "https://yasrise.run/api/mail/webhook", events: ["inbox.email.received"] }] };
  if (path === "/webhooks/w1") return { id: "w1", signing_secret: `whsec_${SECRET}` };
  if (path === "/inboxes") return { data: [{ id: "box", email_address: "info@example.test", name: "Info", unread: 1 }] };
  if (path.endsWith("/emails") && path.includes("threads")) {
    return { data: ["m1", "m2"].map((id) => ({ id, direction: "inbound", from: "Someone <someone@example.test>", to: ["info@example.test"], subject: "A question", text: "Hello?", read: false, received_at: "2026-12-28T10:00:00Z" })) };
  }
  if (path.includes("/threads/")) return { id: "t1", subject: "A question", folder: "inbox", read: false };
  return { id: "sent" };
}

beforeAll(async () => {
  process.env.RESEND_API_KEY = "re_test";
  await saveMailSetting(SERVER, "info@example.test", "notify_email", "owner@example.test", await addMember());
});
afterAll(() => {
  delete process.env.RESEND_API_KEY;
});
beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    const { pathname } = new URL(String(url));
    calls.push(`${init?.method ?? "GET"} ${pathname}`);
    return Response.json(answer(pathname));
  });
});

async function deliver(email: string, { secret = SECRET, at = Date.now() } = {}) {
  const { POST } = await import("@/app/api/mail/webhook/route");
  const body = JSON.stringify({ type: "inbox.email.received", data: { inbox_id: "box", thread_id: "t1", email_id: email } });
  const time = String(Math.floor(at / 1000));
  const signature = createHmac("sha256", Buffer.from(secret, "base64")).update(`msg_1.${time}.${body}`).digest("base64");
  const headers = { "svix-id": "msg_1", "svix-timestamp": time, "svix-signature": `v1,${signature}` };
  const response = await POST(new Request("https://yasrise.run/api/mail/webhook", { method: "POST", body, headers }));
  return [response.status, ((await response.json()) as { reminder?: string }).reminder];
}

it("asks Resend nothing while the switches are off", async () => {
  await deliver("m1");
  expect(calls).toEqual([]);
  expect(await query("SELECT * FROM mail_notifications")).toEqual([]);
  expect(await outbox(SERVER)).toEqual([]);
});

it("believes only our own signature, and only a fresh one", async () => {
  await setSwitch(SERVER, "mail", true);
  expect((await deliver("m1", { secret: Buffer.from("somebody else").toString("base64") }))[0]).toBe(401);
  expect((await deliver("m1", { at: Date.now() - 3600_000 }))[0]).toBe(401);
  expect(calls).not.toContain("POST /emails");
});

it("reminds once per mail", async () => {
  expect(await deliver("m1")).toEqual([200, "sent"]);
  expect(await deliver("m1")).toEqual([200, "skipped"]);
  expect(await deliver("m2")).toEqual([200, "sent"]);
  expect(calls.filter((call) => call === "POST /emails")).toHaveLength(2);
});
