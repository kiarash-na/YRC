import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Admin } from "@/db/access";
import {
  batchIdempotencyKey,
  getEventMessages,
  notifyPromotions,
  runEventEmailJob,
  sendEventMessage,
  sendEventReminderNow,
  sendEventReminders,
} from "@/lib/event-emails";
import { berlinTomorrow } from "@/lib/event-email-content";
import { berlinToday } from "@/lib/participants";

import { env } from "../helpers/cloudflare-workers";
import * as helpers from "../helpers/db";

/* The event mails against a real D1, with Resend's batch call replaced. The switch `mail`: event-mails-off.test.ts. */

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/resend", () => ({
  resend: () => ({ batch: { send } }),
  mailWorks: async () => Boolean(process.env.RESEND_API_KEY),
}));

const { query, withDatabase } = helpers;
withDatabase();

type Row = Record<string, string | number | null>;
/** Now, as the tables keep times. */
const now6 = () => new Date().toISOString().replace("Z", "000Z");
type BatchEmail = { from: string; to: string[]; subject: string; html: string; replyTo?: string };
type BatchOptions = { idempotencyKey: string; batchValidation: string };

/** Resend accepts every email unless `reject` names indexes in a call. */
function acceptAll(reject: (call: number) => number[] = () => []) {
  let call = 0;
  send.mockImplementation(async (payload: BatchEmail[]) => {
    const rejected = reject(call++);
    return {
      data: {
        data: payload.filter((_, i) => !rejected.includes(i)).map((_, i) => ({ id: `email-${call}-${i}` })),
        errors: rejected.map((index) => ({ index, message: "Invalid `to` field" })),
      },
      error: null,
    };
  });
}

const sentTo = () => send.mock.calls.flatMap(([payload]) => (payload as BatchEmail[]).map((e) => e.to[0]));

const addEvent = (more: Row = {}) =>
  helpers.addEvent(0, { title: "Loop of Love", event_date: "2099-06-01", start_time: "06:45:00", duration_minutes: 60, ...more });

/** A member with an address and a registration. */
async function addMember(eventId: string, email: string, more: Row = {}): Promise<{ profileId: string; regId: string; email: string }> {
  const profileId = await helpers.addMember("Ana", { email });
  const row: Row = { id: randomUUID(), event_id: eventId, profile_id: profileId, status: "confirmed", ...more };
  const keys = Object.keys(row);
  await query(`INSERT INTO event_registrations (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, ...Object.values(row));
  return { profileId, regId: String(row.id), email };
}
const addMembers = async (eventId: string, name: string, count: number) => {
  const made = [];
  for (let i = 0; i < count; i++) made.push(await addMember(eventId, `${name}${i}@example.com`));
  return made;
};

const reg = async (id: string) => (await query(`SELECT * FROM event_registrations WHERE id = ?`, id))[0];
const messages = () => query(`SELECT * FROM event_messages ORDER BY created_at, id`);

beforeEach(async () => {
  await query(`DELETE FROM events`);
  await query(`DELETE FROM "user"`);
  send.mockReset();
  acceptAll();
  vi.stubEnv("RESEND_API_KEY", "re_test_not_a_real_key");
  vi.stubEnv("EVENT_EMAIL_FROM", "");
  vi.stubEnv("EVENT_EMAIL_REPLY_TO", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("notifyPromotions", () => {
  it("emails promoted members once, marks them and logs the batch", async () => {
    const eventId = await addEvent();
    const promoted = now6();
    const a = await addMember(eventId, "a@example.com", { promoted_at: promoted });
    const strava = await addMember(eventId, "strava-7@strava.yasrise.run", { promoted_at: promoted });
    const never = await addMember(eventId, "b@example.com"); // confirmed from the start
    const waiting = await addMember(eventId, "c@example.com", { status: "waitlisted" });

    expect(await notifyPromotions(eventId)).toBe(1);
    expect(sentTo()).toEqual(["a@example.com"]);

    const [payload, options] = send.mock.calls[0] as [BatchEmail[], BatchOptions];
    expect(payload[0].from).toBe("Yas Rise <events@mail.yasrise.run>");
    expect(payload[0].subject).toBe("You're in: Loop of Love");
    expect(payload[0].html).toContain("calendar.ics");
    expect(payload[0].html).toContain("Hi Ana,");
    expect(options.batchValidation).toBe("permissive");
    expect(options.idempotencyKey).toMatch(new RegExp(`^yrc/waitlist-promoted/${eventId}/\\d{4}-\\d{2}-\\d{2}/[0-9a-f]{32}$`));

    expect((await reg(a.regId)).promotion_notified_at).toBeTruthy();
    // No real email: marked so it isn't scanned again, but never emailed.
    expect((await reg(strava.regId)).promotion_notified_at).toBeTruthy();
    expect((await reg(never.regId)).promotion_notified_at).toBeNull();
    expect((await reg(waiting.regId)).promotion_notified_at).toBeNull();

    expect(await messages()).toHaveLength(1);
    expect((await messages())[0]).toMatchObject({ event_id: eventId, kind: "waitlist_promoted", recipients: 1, sent_by: null });

    // Running again sends nothing.
    send.mockClear();
    expect(await notifyPromotions()).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(await messages()).toHaveLength(1);
  });

  it("only marks the recipients Resend accepted", async () => {
    const eventId = await addEvent();
    const promoted = now6();
    const a = await addMember(eventId, "a@example.com", { promoted_at: promoted });
    const b = await addMember(eventId, "b@example", { promoted_at: promoted });
    acceptAll(() => [1]);

    expect(await notifyPromotions()).toBe(1);
    expect((await reg(a.regId)).promotion_notified_at).toBeTruthy();
    expect((await reg(b.regId)).promotion_notified_at).toBeNull();
  });

  it("skips events that are over and never throws", async () => {
    const past = await addEvent({ event_date: "2020-01-01" });
    await addMember(past, "a@example.com", { promoted_at: "2020-01-01T00:00:00.000000Z" });
    expect(await notifyPromotions()).toBe(0);
    expect(send).not.toHaveBeenCalled();

    const eventId = await addEvent();
    await addMember(eventId, "b@example.com", { promoted_at: now6() });
    send.mockRejectedValue(new Error("network down"));
    expect(await notifyPromotions(eventId)).toBe(0);

    const database = env.DB;
    env.DB = { prepare: () => { throw new Error("D1_ERROR: down"); } };
    expect(await notifyPromotions()).toBe(0);
    env.DB = database;
    expect(await notifyPromotions("not-a-uuid")).toBe(0);
  });

  it("does nothing without RESEND_API_KEY", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const eventId = await addEvent();
    const a = await addMember(eventId, "a@example.com", { promoted_at: now6() });
    expect(await notifyPromotions()).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect((await reg(a.regId)).promotion_notified_at).toBeNull();
  });
});

describe("sendEventReminders", () => {
  const now = new Date("2026-03-28T16:00:00Z"); // cron time, the day before the DST switch

  it("reminds confirmed members of tomorrow's events, once", async () => {
    const tomorrow = await addEvent({ event_date: "2026-03-29", what_to_bring: "Headlamp", route_gpx_path: "routes/r.gpx" });
    const later = await addEvent({ event_date: "2026-03-30" });
    const a = await addMember(tomorrow, "a@example.com");
    const strava = await addMember(tomorrow, "strava-1@strava.yasrise.run");
    const waiting = await addMember(tomorrow, "w@example.com", { status: "waitlisted" });
    await addMember(later, "l@example.com");

    const run = await sendEventReminders(now);
    expect(run.date).toBe("2026-03-29");
    expect(run.configured).toBe(true);
    expect(run.sent).toBe(1);
    expect(run.events).toEqual([
      expect.objectContaining({ eventId: tomorrow, sent: 1, skipped: 1, failed: 0 }),
    ]);
    expect(sentTo()).toEqual(["a@example.com"]);

    const [payload, options] = send.mock.calls[0] as [BatchEmail[], BatchOptions];
    expect(payload[0].subject).toBe("Tomorrow: Loop of Love at 06:45");
    expect(payload[0].html).toContain("Headlamp");
    expect(payload[0].html).toContain("http://localhost:3000/routes/r.gpx");
    expect(payload[0].html).toContain("unregister");
    expect(options.idempotencyKey).toMatch(new RegExp(`^yrc/reminder/${tomorrow}/2026-03-29/`));

    expect((await reg(a.regId)).reminder_sent_at).toBeTruthy();
    expect((await reg(strava.regId)).reminder_sent_at).toBeTruthy();
    expect((await reg(waiting.regId)).reminder_sent_at).toBeNull();
    expect(await messages()).toEqual([
      expect.objectContaining({ event_id: tomorrow, kind: "reminder", audience: "confirmed", recipients: 1, sent_by: null }),
    ]);

    // Idempotent: a second run sends nothing and logs nothing.
    send.mockClear();
    const again = await sendEventReminders(now);
    expect(again.sent).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(await messages()).toHaveLength(1);
  });

  it("sends in batches of 100 and retries only what failed", async () => {
    const eventId = await addEvent({ event_date: "2026-03-29" });
    const members = await addMembers(eventId, "runner", 230);
    // The second batch fails outright, on its retry too.
    let call = 0;
    send.mockImplementation(async (payload: BatchEmail[]) => {
      const n = call++;
      return n === 1 || n === 2
        ? { data: null, error: { name: "rate_limit_exceeded", message: "Too many requests" } }
        : { data: { data: payload.map((_, i) => ({ id: `e${i}` })), errors: [] }, error: null };
    });

    const run = await sendEventReminders(now);
    expect(send.mock.calls.map(([payload]) => (payload as BatchEmail[]).length)).toEqual([100, 100, 100, 30]);
    expect(run.events[0]).toMatchObject({ sent: 130, failed: 100, skipped: 0 });
    const keys = send.mock.calls.map(([, options]) => (options as BatchOptions).idempotencyKey);
    // The retry reuses its batch's key (Resend dedupes if the first try went through).
    expect(keys[1]).toBe(keys[2]);
    expect(new Set(keys).size).toBe(3);

    const left = new Set((await query(`SELECT id FROM event_registrations WHERE reminder_sent_at IS NULL`)).map((row) => row.id));
    const unmarked = members.filter((m) => left.has(m.regId));
    expect(unmarked).toHaveLength(100);

    // Next run: only the 100 that failed.
    send.mockClear();
    acceptAll();
    const retry = await sendEventReminders(now);
    expect(retry.sent).toBe(100);
    expect(sentTo().sort()).toEqual(unmarked.map((m) => m.email).sort());
    expect((await messages()).map((m) => m.recipients)).toEqual([130, 100]);
  }, 15_000);

  it("retries a batch that failed as a whole once, with the same key", async () => {
    const eventId = await addEvent({ event_date: "2026-03-29" });
    const members = await addMembers(eventId, "again", 3);
    let call = 0;
    send.mockImplementation(async (payload: BatchEmail[]) => {
      if (call++ === 0) throw new Error("socket hang up");
      return { data: { data: payload.map((_, i) => ({ id: `e${i}` })), errors: [] }, error: null };
    });

    const run = await sendEventReminders(now);
    expect(send).toHaveBeenCalledTimes(2);
    const [[, first], [, second]] = send.mock.calls as [unknown, BatchOptions][];
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(run.events[0]).toMatchObject({ sent: 3, failed: 0 });
    for (const m of members) expect((await reg(m.regId)).reminder_sent_at).toBeTruthy();
  });

  it("reports and sends nothing without RESEND_API_KEY", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const eventId = await addEvent({ event_date: "2026-03-29" });
    const a = await addMember(eventId, "a@example.com");
    const run = await sendEventReminders(now);
    expect(run).toEqual({ date: "2026-03-29", configured: false, sent: 0, events: [] });
    expect(send).not.toHaveBeenCalled();
    expect((await reg(a.regId)).reminder_sent_at).toBeNull();
  });

  it("uses the same key for an identical retry", () => {
    const payload = [{ to: ["a@example.com"], subject: "s" }];
    expect(batchIdempotencyKey("reminder/e/2026-03-29", payload)).toBe(
      batchIdempotencyKey("reminder/e/2026-03-29", [{ to: ["a@example.com"], subject: "s" }]),
    );
    expect(batchIdempotencyKey("reminder/e/2026-03-29", payload)).not.toBe(
      batchIdempotencyKey("reminder/e/2026-03-29", [{ to: ["b@example.com"], subject: "s" }]),
    );
  });
});

describe("sendEventReminderNow", () => {
  it("reminds the confirmed members who haven't had it and records the admin", async () => {
    const eventId = await addEvent();
    const a = await addMember(eventId, "a@example.com");
    await addMember(eventId, "b@example.com", { reminder_sent_at: "2099-05-31T16:00:00.000000Z" });
    const adminId = await helpers.addMember("Kia");

    expect(await sendEventReminderNow(eventId, adminId)).toEqual({ ok: true, sent: 1, skipped: 0, failed: 0 });
    expect(sentTo()).toEqual(["a@example.com"]);
    expect((await reg(a.regId)).reminder_sent_at).toBeTruthy();
    expect((await messages())[0]).toMatchObject({ kind: "reminder", sent_by: adminId });

    expect(await sendEventReminderNow(eventId, adminId)).toEqual({ ok: true, sent: 0, skipped: 0, failed: 0 });
  });

  it("refuses past events, unknown ids and a missing API key", async () => {
    const past = await addEvent({ event_date: "2020-01-01", is_past: 1 });
    expect(await sendEventReminderNow(past)).toMatchObject({ ok: false, error: expect.stringContaining("over") });
    expect(await sendEventReminderNow(randomUUID())).toMatchObject({ ok: false });
    expect(await sendEventReminderNow("nope")).toMatchObject({ ok: false });
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await sendEventReminderNow(await addEvent())).toMatchObject({
      ok: false,
      error: expect.stringContaining("RESEND_API_KEY"),
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("fails clearly when Resend accepts nothing", async () => {
    const eventId = await addEvent();
    await addMember(eventId, "a@example.com");
    send.mockResolvedValue({ data: null, error: { name: "application_error", message: "down" } });
    expect(await sendEventReminderNow(eventId)).toMatchObject({ ok: false });
  });
});

describe("sendEventMessage", () => {
  const message = { subject: "Bus at 7", body: "Hi all,\n\nThe bus leaves at **7**." };

  async function setup() {
    const eventId = await addEvent();
    const confirmed = await addMember(eventId, "c@example.com");
    await addMember(eventId, "strava-2@strava.yasrise.run");
    await addMember(eventId, "w@example.com", { status: "waitlisted" });
    const walkIn = await helpers.addMember("Walk", { email: "walkin@example.com" });
    for (const id of [confirmed.profileId, walkIn]) await query(`INSERT INTO event_attendance (event_id, profile_id) VALUES (?, ?)`, eventId, id);
    return { eventId };
  }

  it.each([
    ["confirmed", ["c@example.com"], 1],
    ["waitlisted", ["w@example.com"], 0],
    ["all", ["c@example.com", "w@example.com"], 1],
    ["checked_in", ["c@example.com", "walkin@example.com"], 0],
  ] as const)("sends to %s", async (audience, emails, skipped) => {
    const { eventId } = await setup();
    const adminId = await helpers.addMember("Kia");
    const result = await sendEventMessage(eventId, { ...message, audience }, adminId);
    expect(result).toEqual({ ok: true, sent: emails.length, skipped, failed: 0 });
    expect(sentTo().sort()).toEqual([...emails].sort());

    const [payload] = send.mock.calls[0] as [BatchEmail[]];
    expect(payload[0].subject).toBe("Bus at 7");
    expect(payload[0].html).toContain("<strong>7</strong>");
    expect(payload[0].html).toContain("View the event");
    expect(await messages()).toEqual([
      expect.objectContaining({ kind: "message", audience, recipients: emails.length, sent_by: adminId, subject: "Bus at 7" }),
    ]);
  });

  it("sets the reply-to and sender from the environment", async () => {
    vi.stubEnv("EVENT_EMAIL_FROM", "YRC Events <hello@mail.yasrise.run>");
    vi.stubEnv("EVENT_EMAIL_REPLY_TO", "team@example.com");
    const { eventId } = await setup();
    await sendEventMessage(eventId, { ...message, audience: "confirmed" });
    const [payload] = send.mock.calls[0] as [BatchEmail[]];
    expect(payload[0]).toMatchObject({ from: "YRC Events <hello@mail.yasrise.run>", replyTo: "team@example.com" });
    expect(payload[0].html).toContain("Just reply to this email.");
  });

  it("refuses when nobody can be emailed", async () => {
    const eventId = await addEvent();
    expect(await sendEventMessage(eventId, { ...message, audience: "waitlisted" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("nobody"),
    });
    await addMember(eventId, "strava-3@strava.yasrise.run");
    expect(await sendEventMessage(eventId, { ...message, audience: "confirmed" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Strava"),
    });
    expect(send).not.toHaveBeenCalled();
    expect(await messages()).toHaveLength(0);
  });

  it("refuses the exact same message to the same group within 24 hours", async () => {
    const { eventId } = await setup();
    expect((await sendEventMessage(eventId, { ...message, audience: "confirmed" })).ok).toBe(true);
    expect(await sendEventMessage(eventId, { ...message, audience: "confirmed" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("last 24 hours"),
    });
    // A different group or text is fine.
    expect((await sendEventMessage(eventId, { ...message, audience: "all" })).ok).toBe(true);
    expect((await sendEventMessage(eventId, { ...message, body: "Changed", audience: "confirmed" })).ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("validates input and handles a missing key or a failed send", async () => {
    const { eventId } = await setup();
    expect(await sendEventMessage(eventId, { ...message, audience: "everyone" })).toMatchObject({ ok: false });
    expect(await sendEventMessage(eventId, { subject: "", body: "x", audience: "all" })).toMatchObject({ ok: false });
    expect(await sendEventMessage(randomUUID(), { ...message, audience: "all" })).toMatchObject({
      ok: false,
      error: "That event doesn't exist any more.",
    });

    send.mockResolvedValue({ data: null, error: { name: "application_error", message: "down" } });
    expect(await sendEventMessage(eventId, { ...message, audience: "all" })).toMatchObject({ ok: false });
    expect(await messages()).toHaveLength(0);

    vi.stubEnv("RESEND_API_KEY", "");
    send.mockClear();
    expect(await sendEventMessage(eventId, { ...message, audience: "all" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("RESEND_API_KEY"),
    });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("getEventMessages", () => {
  it("lists the log newest first with the admin's name", async () => {
    const eventId = await addEvent();
    const adminId = await helpers.addMember("Kia");
    const log = (id: string, event: string, kind: string, subject: string, audience: string, recipients: number, by: string | null, at: string) =>
      query(
        `INSERT INTO event_messages (id, event_id, kind, subject, body, audience, recipients, sent_by, created_at) VALUES (?, ?, ?, ?, 'x', ?, ?, ?, ?)`,
        ...[id, event, kind, subject, audience, recipients, by, at],
      );
    const [first, second] = [randomUUID(), randomUUID()];
    await log(first, eventId, "reminder", "Old", "confirmed", 3, null, "2026-12-01T10:00:00.000000Z");
    await log(second, eventId, "message", "New", "all", 5, adminId, "2026-12-02T10:00:00.000000Z");
    await log(randomUUID(), await addEvent(), "message", "Other event", "all", 1, null, "2026-12-03T10:00:00.000000Z");
    const admin: Admin = { kind: "admin", id: adminId };
    expect(await getEventMessages(admin, eventId)).toEqual([
      { id: second, kind: "message", subject: "New", audience: "all", recipients: 5, createdAt: "2026-12-02T10:00:00.000000Z", sentBy: "Kia" },
      { id: first, kind: "reminder", subject: "Old", audience: "confirmed", recipients: 3, createdAt: "2026-12-01T10:00:00.000000Z", sentBy: null },
    ]);
    expect(await getEventMessages(admin, "nope")).toEqual([]);
  });
});

describe("runEventEmailJob", () => {
  it("fills waitlists of upcoming events, also without a limit any more, then sends", async () => {
    const now = new Date("2026-03-28T16:00:00Z");
    const capped = await addEvent({ capacity: 1, event_date: "2026-04-05" });
    const moved = await addMember(capped, "moved@example.com", { status: "waitlisted" });
    const unlimited = await addEvent({ event_date: "2026-04-06" });
    const freed = await addMember(unlimited, "freed@example.com", { status: "waitlisted" });
    const over = await addEvent({ capacity: 10, event_date: "2026-03-01", is_past: 1 });
    const stays = await addMember(over, "stays@example.com", { status: "waitlisted" });
    const tomorrow = await addEvent({ event_date: berlinTomorrow(now) });
    await addMember(tomorrow, "a@example.com");

    const summary = await runEventEmailJob(now);
    expect((await reg(moved.regId)).status).toBe("confirmed");
    expect((await reg(freed.regId)).status).toBe("confirmed");
    expect((await reg(stays.regId)).status).toBe("waitlisted");
    expect(summary).toMatchObject({
      date: berlinToday(now),
      emailConfigured: true,
      promoted: 2,
      reminders: { date: "2026-03-29", sent: 1 },
      errors: [],
    });
  });
});
