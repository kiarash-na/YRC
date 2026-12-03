import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The event-email sender against a fake Supabase admin client (in-memory
 * tables, the query-builder calls the sender uses) and a mocked Resend
 * client. No network, no database.
 */

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code: string; message: string } | null };

class FakeQuery implements PromiseLike<Result> {
  private filters: ((row: Row) => boolean)[] = [];
  private op: "select" | "update" | "insert" = "select";
  private values: Row = {};
  private sort: [string, boolean] | null = null;
  private max: number | null = null;
  private single = false;

  constructor(
    private db: FakeDb,
    private table: string,
  ) {}

  select() {
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((r) => r[column] === value);
    return this;
  }
  is(column: string, value: unknown) {
    this.filters.push((r) => (r[column] ?? null) === value);
    return this;
  }
  not(column: string, operator: string, value: unknown) {
    if (operator !== "is") throw new Error(`fake: not.${operator} unsupported`);
    this.filters.push((r) => (r[column] ?? null) !== value);
    return this;
  }
  in(column: string, values: unknown[]) {
    this.filters.push((r) => values.includes(r[column]));
    return this;
  }
  gte(column: string, value: string) {
    this.filters.push((r) => String(r[column]) >= value);
    return this;
  }
  order(column: string, { ascending = true }: { ascending?: boolean } = {}) {
    this.sort = [column, ascending];
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }
  update(values: Row) {
    this.op = "update";
    this.values = values;
    return this;
  }
  insert(values: Row) {
    this.op = "insert";
    this.values = values;
    return this;
  }

  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(onFulfilled, onRejected);
  }

  private run(): Result {
    const rows = (this.db.tables[this.table] ??= []);
    if (this.db.failOn === `${this.table}:${this.op}`) {
      return { data: null, error: { code: "XX000", message: "boom" } };
    }
    if (this.op === "insert") {
      rows.push({ id: randomUUID(), created_at: new Date().toISOString(), ...this.values });
      return { data: null, error: null };
    }
    const matched = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of matched) Object.assign(r, this.values);
      return { data: null, error: null };
    }
    let out = matched.map((r) => ({ ...r }));
    if (this.sort) {
      const [column, ascending] = this.sort;
      out.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1));
    }
    if (this.max !== null) out = out.slice(0, this.max);
    return { data: this.single ? (out[0] ?? null) : out, error: null };
  }
}

class FakeDb {
  tables: Record<string, Row[]> = {};
  users: { id: string; email: string | null }[] = [];
  rpcCalls: { fn: string; args: Row }[] = [];
  failOn: string | null = null;

  from(table: string) {
    return new FakeQuery(this, table);
  }
  async rpc(fn: string, args: Row) {
    this.rpcCalls.push({ fn, args });
    return { data: 1, error: null };
  }
  auth = {
    admin: {
      listUsers: async ({ page, perPage }: { page: number; perPage: number }) => ({
        data: { users: this.users.slice((page - 1) * perPage, page * perPage) },
        error: null,
      }),
    },
  };
}

const holder = vi.hoisted(() => ({ db: null as unknown }));
const send = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => holder.db }));
vi.mock("resend", () => ({
  Resend: class {
    batch = { send };
  },
}));

const {
  batchIdempotencyKey,
  getEventMessages,
  notifyPromotions,
  runEventEmailCron,
  sendEventMessage,
  sendEventReminderNow,
  sendEventReminders,
} = await import("@/lib/event-emails");
const { berlinTomorrow } = await import("@/lib/event-email-content");
const { berlinToday } = await import("@/lib/participants");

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

let db: FakeDb;

function addEvent(overrides: Row = {}): string {
  const id = randomUUID();
  (db.tables.events ??= []).push({
    id,
    slug: `run-${id.slice(0, 8)}`,
    title: "Loop of Love",
    event_date: "2099-06-01",
    end_date: null,
    start_time: "06:45:00",
    duration_minutes: 60,
    meeting_point: "Rüttenauerplatz 3, 81245 Munich",
    location: "Café",
    city: "Munich",
    what_to_bring: null,
    route_gpx_path: null,
    is_past: false,
    capacity: null,
    ...overrides,
  });
  return id;
}

/** A member with an auth email (null = none) and a registration. */
function addMember(eventId: string, email: string | null, reg: Row = {}): { profileId: string; regId: string } {
  const profileId = randomUUID();
  const regId = randomUUID();
  db.users.push({ id: profileId, email });
  (db.tables.profiles ??= []).push({ id: profileId, first_name: "Ana", last_name: "Lee" });
  (db.tables.event_registrations ??= []).push({
    id: regId,
    event_id: eventId,
    profile_id: profileId,
    status: "confirmed",
    promoted_at: null,
    promotion_notified_at: null,
    reminder_sent_at: null,
    created_at: new Date().toISOString(),
    ...reg,
  });
  return { profileId, regId };
}

const reg = (id: string) => db.tables.event_registrations.find((r) => r.id === id)!;
const messages = () => db.tables.event_messages ?? [];

beforeEach(() => {
  db = new FakeDb();
  holder.db = db;
  send.mockReset();
  acceptAll();
  vi.stubEnv("RESEND_API_KEY", "re_test_not_a_real_key");
  vi.stubEnv("EVENT_EMAIL_FROM", "");
  vi.stubEnv("EVENT_EMAIL_REPLY_TO", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("notifyPromotions", () => {
  it("emails promoted members once, marks them and logs the batch", async () => {
    const eventId = addEvent();
    const promoted = new Date().toISOString();
    const a = addMember(eventId, "a@example.com", { promoted_at: promoted });
    const strava = addMember(eventId, "strava-7@strava.yasrise.run", { promoted_at: promoted });
    const never = addMember(eventId, "b@example.com"); // confirmed from the start
    const waiting = addMember(eventId, "c@example.com", { status: "waitlisted" });

    expect(await notifyPromotions(eventId)).toBe(1);
    expect(sentTo()).toEqual(["a@example.com"]);

    const [payload, options] = send.mock.calls[0] as [BatchEmail[], BatchOptions];
    expect(payload[0].from).toBe("Yas Rise <events@mail.yasrise.run>");
    expect(payload[0].subject).toBe("You're in: Loop of Love");
    expect(payload[0].html).toContain("calendar.ics");
    expect(payload[0].html).toContain("Hi Ana,");
    expect(options.batchValidation).toBe("permissive");
    expect(options.idempotencyKey).toMatch(new RegExp(`^yrc/waitlist-promoted/${eventId}/\\d{4}-\\d{2}-\\d{2}/[0-9a-f]{32}$`));

    expect(reg(a.regId).promotion_notified_at).toBeTruthy();
    // No real email: marked so it isn't scanned again, but never emailed.
    expect(reg(strava.regId).promotion_notified_at).toBeTruthy();
    expect(reg(never.regId).promotion_notified_at).toBeNull();
    expect(reg(waiting.regId).promotion_notified_at).toBeNull();

    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toMatchObject({ event_id: eventId, kind: "waitlist_promoted", recipients: 1, sent_by: null });

    // Running again sends nothing.
    send.mockClear();
    expect(await notifyPromotions()).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(messages()).toHaveLength(1);
  });

  it("only marks the recipients Resend accepted", async () => {
    const eventId = addEvent();
    const promoted = new Date().toISOString();
    const a = addMember(eventId, "a@example.com", { promoted_at: promoted });
    const b = addMember(eventId, "b@example", { promoted_at: promoted });
    acceptAll(() => [1]);

    expect(await notifyPromotions()).toBe(1);
    expect(reg(a.regId).promotion_notified_at).toBeTruthy();
    expect(reg(b.regId).promotion_notified_at).toBeNull();
  });

  it("skips events that are over and never throws", async () => {
    const past = addEvent({ event_date: "2020-01-01" });
    addMember(past, "a@example.com", { promoted_at: "2020-01-01T00:00:00Z" });
    expect(await notifyPromotions()).toBe(0);
    expect(send).not.toHaveBeenCalled();

    const eventId = addEvent();
    addMember(eventId, "a@example.com", { promoted_at: new Date().toISOString() });
    send.mockRejectedValue(new Error("network down"));
    expect(await notifyPromotions(eventId)).toBe(0);

    db.failOn = "events:select";
    expect(await notifyPromotions()).toBe(0);
    expect(await notifyPromotions("not-a-uuid")).toBe(0);
  });

  it("does nothing without RESEND_API_KEY", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const eventId = addEvent();
    const a = addMember(eventId, "a@example.com", { promoted_at: new Date().toISOString() });
    expect(await notifyPromotions()).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(reg(a.regId).promotion_notified_at).toBeNull();
  });
});

describe("sendEventReminders", () => {
  const now = new Date("2026-03-28T16:00:00Z"); // cron time, the day before the DST switch

  it("reminds confirmed members of tomorrow's events, once", async () => {
    const tomorrow = addEvent({ event_date: "2026-03-29", what_to_bring: "Headlamp", route_gpx_path: "routes/r.gpx" });
    const later = addEvent({ event_date: "2026-03-30" });
    const a = addMember(tomorrow, "a@example.com");
    const strava = addMember(tomorrow, "strava-1@strava.yasrise.run");
    const waiting = addMember(tomorrow, "w@example.com", { status: "waitlisted" });
    addMember(later, "l@example.com");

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
    expect(payload[0].html).toContain("https://example.supabase.co/storage/v1/object/public/event-routes/routes/r.gpx");
    expect(payload[0].html).toContain("unregister");
    expect(options.idempotencyKey).toMatch(new RegExp(`^yrc/reminder/${tomorrow}/2026-03-29/`));

    expect(reg(a.regId).reminder_sent_at).toBeTruthy();
    expect(reg(strava.regId).reminder_sent_at).toBeTruthy();
    expect(reg(waiting.regId).reminder_sent_at).toBeNull();
    expect(messages()).toEqual([
      expect.objectContaining({ event_id: tomorrow, kind: "reminder", audience: "confirmed", recipients: 1, sent_by: null }),
    ]);

    // Idempotent: a second run sends nothing and logs nothing.
    send.mockClear();
    const again = await sendEventReminders(now);
    expect(again.sent).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(messages()).toHaveLength(1);
  });

  it("sends in batches of 100 and retries only what failed", async () => {
    const eventId = addEvent({ event_date: "2026-03-29" });
    const members = Array.from({ length: 230 }, (_, i) => addMember(eventId, `runner${i}@example.com`));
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

    const unmarked = members.filter((m) => !reg(m.regId).reminder_sent_at);
    expect(unmarked).toHaveLength(100);

    // Next run: only the 100 that failed.
    send.mockClear();
    acceptAll();
    const retry = await sendEventReminders(now);
    expect(retry.sent).toBe(100);
    expect(sentTo().sort()).toEqual(unmarked.map((m) => db.users.find((u) => u.id === m.profileId)!.email).sort());
    expect(messages().map((m) => m.recipients)).toEqual([130, 100]);
  }, 15_000);

  it("retries a batch that failed as a whole once, with the same key", async () => {
    const eventId = addEvent({ event_date: "2026-03-29" });
    const members = Array.from({ length: 3 }, (_, i) => addMember(eventId, `again${i}@example.com`));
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
    expect(members.every((m) => reg(m.regId).reminder_sent_at)).toBe(true);
  });

  it("leaves members unmarked when their Auth record can't be loaded", async () => {
    const eventId = addEvent({ event_date: "2026-03-29" });
    const known = addMember(eventId, "known@example.com");
    const lost = addMember(eventId, "lost@example.com");
    db.users = db.users.filter((u) => u.id !== lost.profileId); // the lookup misses them
    acceptAll();

    const run = await sendEventReminders(now);
    expect(sentTo()).toEqual(["known@example.com"]);
    expect(run.events[0]).toMatchObject({ sent: 1, skipped: 0, failed: 1 });
    expect(reg(known.regId).reminder_sent_at).not.toBeNull();
    expect(reg(lost.regId).reminder_sent_at).toBeNull();
  });

  it("reports and sends nothing without RESEND_API_KEY", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const eventId = addEvent({ event_date: "2026-03-29" });
    const a = addMember(eventId, "a@example.com");
    const run = await sendEventReminders(now);
    expect(run).toEqual({ date: "2026-03-29", configured: false, sent: 0, events: [] });
    expect(send).not.toHaveBeenCalled();
    expect(reg(a.regId).reminder_sent_at).toBeNull();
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
    const eventId = addEvent();
    const a = addMember(eventId, "a@example.com");
    addMember(eventId, "b@example.com", { reminder_sent_at: "2099-05-31T16:00:00Z" });
    const adminId = randomUUID();

    expect(await sendEventReminderNow(eventId, adminId)).toEqual({ ok: true, sent: 1, skipped: 0, failed: 0 });
    expect(sentTo()).toEqual(["a@example.com"]);
    expect(reg(a.regId).reminder_sent_at).toBeTruthy();
    expect(messages()[0]).toMatchObject({ kind: "reminder", sent_by: adminId });

    expect(await sendEventReminderNow(eventId, adminId)).toEqual({ ok: true, sent: 0, skipped: 0, failed: 0 });
  });

  it("refuses past events, unknown ids and a missing API key", async () => {
    const past = addEvent({ event_date: "2020-01-01", is_past: true });
    expect(await sendEventReminderNow(past)).toMatchObject({ ok: false, error: expect.stringContaining("over") });
    expect(await sendEventReminderNow(randomUUID())).toMatchObject({ ok: false });
    expect(await sendEventReminderNow("nope")).toMatchObject({ ok: false });
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await sendEventReminderNow(addEvent())).toMatchObject({
      ok: false,
      error: expect.stringContaining("RESEND_API_KEY"),
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("fails clearly when Resend accepts nothing", async () => {
    const eventId = addEvent();
    addMember(eventId, "a@example.com");
    send.mockResolvedValue({ data: null, error: { name: "application_error", message: "down" } });
    expect(await sendEventReminderNow(eventId)).toMatchObject({ ok: false });
  });
});

describe("sendEventMessage", () => {
  const message = { subject: "Bus at 7", body: "Hi all,\n\nThe bus leaves at **7**." };

  function setup() {
    const eventId = addEvent();
    const confirmed = addMember(eventId, "c@example.com");
    addMember(eventId, "strava-2@strava.yasrise.run");
    addMember(eventId, "w@example.com", { status: "waitlisted" });
    const walkIn = randomUUID();
    db.users.push({ id: walkIn, email: "walkin@example.com" });
    db.tables.event_attendance = [
      { event_id: eventId, profile_id: confirmed.profileId },
      { event_id: eventId, profile_id: walkIn },
    ];
    return { eventId };
  }

  it.each([
    ["confirmed", ["c@example.com"], 1],
    ["waitlisted", ["w@example.com"], 0],
    ["all", ["c@example.com", "w@example.com"], 1],
    ["checked_in", ["c@example.com", "walkin@example.com"], 0],
  ] as const)("sends to %s", async (audience, emails, skipped) => {
    const { eventId } = setup();
    const adminId = randomUUID();
    const result = await sendEventMessage(eventId, { ...message, audience }, adminId);
    expect(result).toEqual({ ok: true, sent: emails.length, skipped, failed: 0 });
    expect(sentTo().sort()).toEqual([...emails].sort());

    const [payload] = send.mock.calls[0] as [BatchEmail[]];
    expect(payload[0].subject).toBe("Bus at 7");
    expect(payload[0].html).toContain("<strong>7</strong>");
    expect(payload[0].html).toContain("View the event");
    expect(messages()).toEqual([
      expect.objectContaining({ kind: "message", audience, recipients: emails.length, sent_by: adminId, subject: "Bus at 7" }),
    ]);
  });

  it("sets the reply-to and sender from the environment", async () => {
    vi.stubEnv("EVENT_EMAIL_FROM", "YRC Events <hello@mail.yasrise.run>");
    vi.stubEnv("EVENT_EMAIL_REPLY_TO", "team@example.com");
    const { eventId } = setup();
    await sendEventMessage(eventId, { ...message, audience: "confirmed" });
    const [payload] = send.mock.calls[0] as [BatchEmail[]];
    expect(payload[0]).toMatchObject({ from: "YRC Events <hello@mail.yasrise.run>", replyTo: "team@example.com" });
    expect(payload[0].html).toContain("Just reply to this email.");
  });

  it("refuses when nobody can be emailed", async () => {
    const eventId = addEvent();
    expect(await sendEventMessage(eventId, { ...message, audience: "waitlisted" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("nobody"),
    });
    addMember(eventId, "strava-3@strava.yasrise.run");
    expect(await sendEventMessage(eventId, { ...message, audience: "confirmed" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Strava"),
    });
    expect(send).not.toHaveBeenCalled();
    expect(messages()).toHaveLength(0);
  });

  it("refuses the exact same message to the same group within 24 hours", async () => {
    const { eventId } = setup();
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
    const { eventId } = setup();
    expect(await sendEventMessage(eventId, { ...message, audience: "everyone" })).toMatchObject({ ok: false });
    expect(await sendEventMessage(eventId, { subject: "", body: "x", audience: "all" })).toMatchObject({ ok: false });
    expect(await sendEventMessage(randomUUID(), { ...message, audience: "all" })).toMatchObject({
      ok: false,
      error: "That event doesn't exist any more.",
    });

    send.mockResolvedValue({ data: null, error: { name: "application_error", message: "down" } });
    expect(await sendEventMessage(eventId, { ...message, audience: "all" })).toMatchObject({ ok: false });
    expect(messages()).toHaveLength(0);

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
    const eventId = addEvent();
    const adminId = randomUUID();
    db.tables.profiles = [{ id: adminId, first_name: "Kia", last_name: "R" }];
    db.tables.event_messages = [
      { id: "1", event_id: eventId, kind: "reminder", subject: "Old", audience: "confirmed", recipients: 3, sent_by: null, created_at: "2026-12-01T10:00:00Z" },
      { id: "2", event_id: eventId, kind: "message", subject: "New", audience: "all", recipients: 5, sent_by: adminId, created_at: "2026-12-02T10:00:00Z" },
      { id: "3", event_id: randomUUID(), kind: "message", subject: "Other event", audience: "all", recipients: 1, sent_by: null, created_at: "2026-12-03T10:00:00Z" },
    ];
    const admin = holder.db as Parameters<typeof getEventMessages>[0];
    expect(await getEventMessages(admin, eventId)).toEqual([
      { id: "2", kind: "message", subject: "New", audience: "all", recipients: 5, createdAt: "2026-12-02T10:00:00Z", sentBy: "Kia R" },
      { id: "1", kind: "reminder", subject: "Old", audience: "confirmed", recipients: 3, createdAt: "2026-12-01T10:00:00Z", sentBy: null },
    ]);
    expect(await getEventMessages(admin, "nope")).toEqual([]);
  });
});

describe("runEventEmailCron", () => {
  it("fills waitlists of upcoming events with a capacity, then sends", async () => {
    const now = new Date("2026-03-28T16:00:00Z");
    const capped = addEvent({ capacity: 10, event_date: "2026-04-05" });
    addEvent({ capacity: null, event_date: "2026-04-05" });
    addEvent({ capacity: 10, event_date: "2026-03-01", is_past: true });
    const tomorrow = addEvent({ event_date: berlinTomorrow(now) });
    addMember(tomorrow, "a@example.com");

    const summary = await runEventEmailCron(now);
    expect(db.rpcCalls).toEqual([{ fn: "promote_waitlist", args: { p_event_id: capped } }]);
    expect(summary).toMatchObject({
      date: berlinToday(now),
      emailConfigured: true,
      promoted: 1,
      promotionEmails: 0,
      reminders: { date: "2026-03-29", sent: 1 },
      errors: [],
    });
  });
});
