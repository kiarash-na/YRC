import type { LanguageModelV4Content, LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Admin } from "@/db/access";
import { runAgentTurn } from "@/lib/agent/loop";
import { AGENT_TOOLS, agentLoopTools, ToolInputError } from "@/lib/agent/tools";

import { env } from "../helpers/cloudflare-workers";
import { addMember, query, withDatabase } from "../helpers/db";

/**
 * The Agent's tools on a real D1, with the admin actions, mails and the media library
 * replaced: input checks, what gets written, and that every change waits for
 * the admin's confirmation.
 */

const actions = vi.hoisted(() => ({
  adminRegisterMember: vi.fn(),
  adminCancelRegistration: vi.fn(),
  adminSetRegistrationStatus: vi.fn(),
  adminCheckIn: vi.fn(),
  adminUndoCheckIn: vi.fn(),
}));
const notifyPromotions = vi.hoisted(() => vi.fn(async () => 0));
const revalidatePath = vi.hoisted(() => vi.fn());
const loadGpxRoute = vi.hoisted(() => vi.fn());
const missingMedia = vi.hoisted(() => vi.fn(async (): Promise<string[]> => []));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/actions/participants-admin", () => actions);
vi.mock("@/lib/event-emails", () => ({ notifyPromotions }));
vi.mock("@/lib/agent/media-check", () => ({ missingMedia }));
vi.mock("@/lib/newsletter", () => ({ NewsletterError: class NewsletterError extends Error {} }));
vi.mock("@/lib/event-route", () => ({ loadGpxRoute }));

withDatabase();

// ---------------------------------------------------------------------------
// fixtures + helpers
// ---------------------------------------------------------------------------

const EVENT_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const WALK_IN_ID = "44444444-4444-4444-8444-444444444444";
const ADMIN_USER_ID = "99999999-9999-4999-8999-999999999999";
const admin: Admin = { kind: "admin", id: ADMIN_USER_ID };
const ctx = { seatId: "seat-1", admin };

const EVENT = {
  id: EVENT_ID,
  slug: "loop-of-love",
  title: "Loop of Love",
  excerpt: "x",
  cover: "/x.jpg",
  location: "Park",
  city: "Berlin",
  category: "social",
  event_date: "2026-12-12",
  is_past: false,
  capacity: 2,
};

const tool = (name: string) => {
  const t = AGENT_TOOLS.get(name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};
const run = (name: string, input: Record<string, unknown>) => tool(name).run(input, ctx);

type Row = Record<string, unknown>;

/** Puts a row in as the database keeps it. */
async function put(table: string, row: Row) {
  const keys = Object.keys(row);
  const values = Object.values(row).map((v) => (typeof v === "boolean" ? Number(v) : v && typeof v === "object" ? JSON.stringify(v) : v));
  await query(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, ...values);
}
/** Exactly these events. */
async function eventsWorld(rows: Row[]) {
  await query(`DELETE FROM events`);
  for (const row of rows) await put("events", row);
}
async function person(id: string, first: string, last: string, more: Row = {}) {
  const made = await addMember(first, { email: `${id}@example.com` });
  await query(`UPDATE profiles SET last_name = ? WHERE id = ?`, last, made);
  // The tables follow the id of the member.
  await query(`DELETE FROM "user" WHERE id = ?`, made);
  const at = "2026-01-01T00:00:00.000Z";
  await put('"user"', { id, email: `${id}@example.com`, emailVerified: 1, createdAt: at, updatedAt: at });
  const { email, ...profile } = more;
  const columns: Row = { first_name: first, last_name: last, ...profile };
  for (const [key, value] of Object.entries(columns)) await query(`UPDATE profiles SET ${key} = ? WHERE id = ?`, value, id);
  if (email) await query(`UPDATE "user" SET email = ? WHERE id = ?`, email, id);
}
const eventRow = async (slug: string) => (await query(`SELECT * FROM events WHERE slug = ?`, slug))[0];
const everything = async () =>
  JSON.stringify(
    await Promise.all(["events", "event_registrations", "event_attendance", "score_entries", "score_actions"].map((t) => query(`SELECT * FROM ${t} ORDER BY 1`))),
  );
const prepare = (name: string, input: Row) => tool(name).prepare!(input, ctx);
/** Every query fails, as when D1 is down. */
async function withoutDatabase<T>(work: () => Promise<T>): Promise<T> {
  const database = env.DB;
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  env.DB = { prepare: () => { throw new Error("D1_ERROR: secret table"); } };
  try {
    return await work();
  } finally {
    env.DB = database;
    spy.mockRestore();
  }
}
const summary = (name: string, input: Row) => tool(name).summarize(input, ctx);

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T10:00:00Z") }));
afterAll(() => void vi.useRealTimers());
beforeAll(() => put("score_actions", { key: "admin_adjustment", points: 0, description: "By an admin" }));

/** The world of most tests: one event, one named member. */
beforeEach(async () => {
  await query(`DELETE FROM "user"`);
  await person(MEMBER_ID, "Sara", "Kim", { city: "Berlin", country: "DE", email: "sara@example.com" });
  await person(ADMIN_USER_ID, "Ada", "Min");
  await eventsWorld([EVENT]);
  vi.clearAllMocks();
  missingMedia.mockResolvedValue([]);
});

// ---------------------------------------------------------------------------

describe("tool declarations", () => {
  it("declares the member and participant tools, gating every change", () => {
    const expected: Record<string, boolean> = {
      find_members: false,
      list_event_people: false,
      register_member: true,
      cancel_registration: true,
      set_registration_status: true,
      check_in_member: true,
      undo_check_in: true,
      adjust_points: true,
    };
    for (const [name, mutates] of Object.entries(expected)) expect(tool(name).mutates, name).toBe(mutates);
  });

  it("has strict, self-consistent input schemas", () => {
    for (const t of AGENT_TOOLS.values()) {
      const schema = t.definition.input_schema as {
        type: string;
        properties: Record<string, unknown>;
        required: string[];
        additionalProperties: boolean;
      };
      expect(schema.type, t.definition.name).toBe("object");
      expect(schema.additionalProperties, t.definition.name).toBe(false);
      for (const key of schema.required) expect(schema.properties, `${t.definition.name}.${key}`).toHaveProperty(key);
    }
    expect(tool("adjust_points").definition.input_schema.required).toEqual(["member_id", "points", "reason"]);
    expect(tool("register_member").definition.input_schema.required).toEqual(["slug", "member_id"]);
  });

  it("offers capacity on create and update, and tells the model the member sees the reason", () => {
    const createProps = (tool("create_event").definition.input_schema as { properties: Record<string, unknown> })
      .properties;
    expect(createProps.capacity).toMatchObject({ type: ["integer", "null"] });
    const changes = (
      tool("update_event").definition.input_schema as { properties: { changes: { properties: Record<string, unknown> } } }
    ).properties.changes.properties;
    expect(changes).toHaveProperty("capacity");
    expect(tool("adjust_points").definition.description).toMatch(/member sees the reason/i);
  });
});

describe("find_members", () => {
  it("strips punctuation and keeps members matching every word", async () => {
    await put("admins", { email: "sara@example.com" });
    await person(OTHER_ID, "Sara", "Lee", { city: "Hamburg" });
    await put("event_registrations", { event_id: EVENT_ID, profile_id: MEMBER_ID });
    const result = await run("find_members", { query: 'kim, (sara)*:"' });
    await query(`DELETE FROM admins`);
    expect(result).toEqual({
      members: [
        { id: MEMBER_ID, name: "Sara Kim", email: "sara@example.com", city: "Berlin", points: 0, registrations: 1, check_ins: 0, is_admin: true, blocked: false },
      ],
    });
  });

  it("hides Strava placeholder emails and flags blocked accounts", async () => {
    await person(OTHER_ID, "Sara", "Lee", { email: "strava-123@strava.yasrise.run" });
    await query(`UPDATE "user" SET banned_until = '2999-01-01T00:00:00.000000Z' WHERE id = ?`, OTHER_ID);
    const result = (await run("find_members", { query: "Lee" })) as { members: Row[] };
    expect(result.members).toHaveLength(1);
    expect(result.members[0]).toMatchObject({ id: OTHER_ID, email: null, blocked: true, points: 0 });
  });

  it("finds upper-case umlauts and sorts like an alphabet", async () => {
    await person(OTHER_ID, "Özlem", "Ärger");
    await person(WALK_IN_ID, "Zoe", "Ärger");
    const result = (await run("find_members", { query: "ärger" })) as { members: Row[] };
    expect(result.members.map((m) => m.name)).toEqual(["Özlem Ärger", "Zoe Ärger"]);
  });

  it("caps the list at 20 and says there are more", async () => {
    for (let i = 0; i < 25; i++) await addMember(`Kimble ${i}`);
    const result = (await run("find_members", { query: "kimble" })) as { members: unknown[]; note?: string };
    expect(result.members).toHaveLength(20);
    expect(result.note).toMatch(/25 match/);
  });

  it("needs at least two letters and never sends raw database errors to the model", async () => {
    await expect(run("find_members", { query: "a" })).rejects.toBeInstanceOf(ToolInputError);
    await expect(run("find_members", { query: "%," })).rejects.toBeInstanceOf(ToolInputError);
    await withoutDatabase(async () => {
      const error = await run("find_members", { query: "sara" }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ToolInputError);
      expect((error as Error).message).not.toMatch(/secret/);
    });
  });
});

describe("existing read tools keep their output", () => {
  it("list_members: same fields and name search, plus the member id", async () => {
    await person(OTHER_ID, "Sara", "O'Brien", { city: "Berlin", country: "DE", strava_athlete_id: 7, created_at: "2026-01-01T00:00:00.000000Z" });
    await put("score_entries", { profile_id: OTHER_ID, action_key: "admin_adjustment", points: 7, note: "x" });
    expect(await run("list_members", { search: "O'Brien" })).toEqual([
      {
        id: OTHER_ID,
        name: "Sara O'Brien",
        city: "Berlin",
        country: "DE",
        strava_linked: true,
        points: 7,
        hidden_from_leaderboard: false,
        joined: "2026-01-01T00:00:00.000000Z",
      },
    ]);
  });

  it("list_events: same fields, plus capacity and confirmed / waitlisted counts", async () => {
    await eventsWorld([{ ...EVENT, capacity: null, start_time: "09:00:00" }, { ...EVENT, id: OTHER_ID, slug: "other", title: "Ötztal", event_date: "2026-12-11" }]);
    await put("event_registrations", { event_id: EVENT_ID, profile_id: MEMBER_ID });
    await put("event_registrations", { event_id: EVENT_ID, profile_id: ADMIN_USER_ID, status: "waitlisted" });
    const loop = {
      slug: "loop-of-love",
      title: "Loop of Love",
      event_date: "2026-12-12",
      end_date: null,
      start_time: "09:00",
      city: "Berlin",
      category: "social",
      is_past: false,
      recurrence: null,
      registration_url: null,
      capacity: "unlimited",
      confirmed: 1,
      waitlisted: 1,
    };
    expect(await run("list_events", { search: "love loop" })).toEqual([loop]);
    expect(((await run("list_events", {})) as Row[]).map((e) => e.slug)).toEqual(["other", "loop-of-love"]);
    expect(((await run("list_events", { search: "ötz" })) as Row[]).map((e) => e.slug)).toEqual(["other"]);
    expect(await run("list_events", { scope: "past" })).toEqual([]);
  });
});

describe("list_event_people", () => {
  it("splits confirmed, waitlist (in order), checked-in and walk-ins, with capacity and counts", async () => {
    const LAST_ID = "77777777-7777-4777-8777-777777777777";
    await person(OTHER_ID, "Lena", "Ott", { email: "strava-9@strava.yasrise.run" });
    await person(LAST_ID, "Max", "Ray");
    await person(WALK_IN_ID, "Walk", "In", { email: "strava-8@strava.yasrise.run" });
    const at = (day: string) => `2026-12-${day}:00.000000Z`;
    const signUp = { event_id: EVENT_ID, status: "waitlisted" };
    await put("event_registrations", { ...signUp, profile_id: MEMBER_ID, created_at: at("01T10:00"), status: "confirmed" });
    await put("event_registrations", { ...signUp, profile_id: OTHER_ID, created_at: at("01T11:00"), added_by: ADMIN_USER_ID });
    await put("event_registrations", { ...signUp, profile_id: LAST_ID, created_at: at("01T12:00") });
    await put("event_attendance", { event_id: EVENT_ID, profile_id: MEMBER_ID, checked_in_at: at("12T08:00"), checked_in_by: ADMIN_USER_ID });
    await put("event_attendance", { event_id: EVENT_ID, profile_id: WALK_IN_ID, checked_in_at: at("12T08:05") });

    const people = (await run("list_event_people", { slug: "loop-of-love" })) as Row;
    expect(people).toMatchObject({
      event: { slug: "loop-of-love", title: "Loop of Love", date: "2026-12-12", is_past: false },
      capacity: 2,
      spots_left: 1,
      counts: { registered: 3, confirmed: 1, waitlisted: 2, checked_in: 2, walk_ins: 1 },
    });
    expect(people.counts).not.toHaveProperty("no_shows");

    // The original lists stay: every registration and every check-in, { name, at } first.
    expect(people.registered).toEqual([
      { name: "Sara Kim", at: at("01T10:00"), member_id: MEMBER_ID, status: "confirmed" },
      { name: "Lena Ott", at: at("01T11:00"), member_id: OTHER_ID, status: "waitlisted", waitlist_position: 1 },
      { name: "Max Ray", at: at("01T12:00"), member_id: LAST_ID, status: "waitlisted", waitlist_position: 2 },
    ]);
    expect(people.checked_in).toEqual([
      { name: "Sara Kim", at: at("12T08:00"), member_id: MEMBER_ID, manual: true, walk_in: false },
      { name: "Walk In", at: at("12T08:05"), member_id: WALK_IN_ID, manual: false, walk_in: true },
    ]);
    expect(people.confirmed).toEqual([
      expect.objectContaining({ member_id: MEMBER_ID, name: "Sara Kim", email: "sara@example.com", checked_in: true }),
    ]);
    expect(people.waitlisted).toEqual([
      expect.objectContaining({ position: 1, member_id: OTHER_ID, email: null, added_by_admin: true }),
      expect.objectContaining({ position: 2, member_id: LAST_ID, added_by_admin: false }),
    ]);
    expect(people.walk_ins).toEqual([{ member_id: WALK_IN_ID, name: "Walk In", email: null, at: at("12T08:05"), manual: false }]);
  });

  it("says unlimited when there's no capacity, and counts no-shows once it's over", async () => {
    await eventsWorld([{ ...EVENT, capacity: null, is_past: true }]);
    await put("event_registrations", { event_id: EVENT_ID, profile_id: MEMBER_ID });
    const people = (await run("list_event_people", { slug: "loop-of-love" })) as Row;
    expect(people.capacity).toBe("unlimited");
    expect(people).not.toHaveProperty("spots_left");
    expect(people.counts).toMatchObject({ confirmed: 1, no_shows: 1 });
  });
});

describe("participant tools", () => {
  it("validates the member id before touching anything", async () => {
    for (const name of ["register_member", "cancel_registration", "check_in_member", "undo_check_in"]) {
      await expect(run(name, { slug: "loop-of-love", member_id: "Sara Kim" }), name).rejects.toBeInstanceOf(ToolInputError);
      await expect(run(name, { slug: "loop-of-love" }), name).rejects.toBeInstanceOf(ToolInputError);
    }
    expect(Object.values(actions).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });

  it("refuses unknown events with a hint", async () => {
    await expect(run("register_member", { slug: "nope", member_id: MEMBER_ID })).rejects.toThrow(/list_events/);
    expect(actions.adminRegisterMember).not.toHaveBeenCalled();
  });

  it("registers through the admin action (waitlist unless confirmed over capacity); the action announces promotions", async () => {
    actions.adminRegisterMember.mockResolvedValue({ ok: true, message: "Sara Kim is on the waitlist (#1) — the event is full" });
    expect(await run("register_member", { slug: "loop-of-love", member_id: MEMBER_ID })).toEqual({
      done: "Sara Kim is on the waitlist (#1) — the event is full",
    });
    expect(actions.adminRegisterMember).toHaveBeenLastCalledWith(EVENT_ID, MEMBER_ID, { confirm: false });
    // adminRegisterMember emails promotions itself; the tool must not double up.
    expect(notifyPromotions).not.toHaveBeenCalled();

    actions.adminRegisterMember.mockResolvedValue({ ok: true, message: "Sara Kim registered" });
    await run("register_member", { slug: "loop-of-love", member_id: MEMBER_ID, confirm_over_capacity: true });
    expect(actions.adminRegisterMember).toHaveBeenLastCalledWith(EVENT_ID, MEMBER_ID, { confirm: true });
  });

  it("hands the action's refusal to the model as a readable error", async () => {
    actions.adminRegisterMember.mockResolvedValue({ ok: false, error: "Sara Kim is already registered." });
    await expect(run("register_member", { slug: "loop-of-love", member_id: MEMBER_ID })).rejects.toThrow(
      new ToolInputError("Sara Kim is already registered."),
    );
    expect(notifyPromotions).not.toHaveBeenCalled();
  });

  it("maps cancel, status, check-in and undo to their actions", async () => {
    for (const fn of Object.values(actions)) fn.mockResolvedValue({ ok: true, message: "ok" });
    const target = { slug: "loop-of-love", member_id: MEMBER_ID };
    await run("cancel_registration", target);
    expect(actions.adminCancelRegistration).toHaveBeenCalledWith(EVENT_ID, MEMBER_ID);
    await run("set_registration_status", { ...target, status: "waitlisted" });
    expect(actions.adminSetRegistrationStatus).toHaveBeenCalledWith(EVENT_ID, MEMBER_ID, "waitlisted");
    await run("check_in_member", target);
    expect(actions.adminCheckIn).toHaveBeenCalledWith(EVENT_ID, MEMBER_ID);
    await run("undo_check_in", target);
    expect(actions.adminUndoCheckIn).toHaveBeenCalledWith(EVENT_ID, MEMBER_ID);

    await expect(run("set_registration_status", { ...target, status: "cancelled" })).rejects.toBeInstanceOf(
      ToolInputError,
    );
    expect(actions.adminSetRegistrationStatus).toHaveBeenCalledTimes(1);
  });

  it("names the member and event on the approval card", async () => {
    expect(await summary("register_member", { slug: "loop-of-love", member_id: MEMBER_ID })).toBe(
      "Register Sara Kim for “Loop of Love” (2026-12-12)",
    );
    expect(
      await summary("register_member", { slug: "loop-of-love", member_id: MEMBER_ID, confirm_over_capacity: true }),
    ).toMatch(/confirmed even if full$/);
    expect(await summary("cancel_registration", { slug: "loop-of-love", member_id: OTHER_ID })).toBe(
      `Remove unknown member ${OTHER_ID} from “Loop of Love” (2026-12-12)`,
    );
    expect(
      await summary("set_registration_status", { slug: "loop-of-love", member_id: MEMBER_ID, status: "confirmed" }),
    ).toBe("Give a confirmed spot to Sara Kim at “Loop of Love” (2026-12-12)");
  });
});

describe("adjust_points", () => {
  const valid = { member_id: MEMBER_ID, points: 50, reason: "  Paced the Sunday long run  " };

  it.each([
    ["zero", { points: 0 }],
    ["too many", { points: 10_001 }],
    ["too few", { points: -10_001 }],
    ["a fraction", { points: 1.5 }],
    ["not a number", { points: "lots" }],
    ["no points", { points: undefined }],
    ["no reason", { reason: undefined }],
    ["a blank reason", { reason: "   " }],
    ["a long reason", { reason: "x".repeat(301) }],
    ["a bad member id", { member_id: "sara" }],
  ])("rejects %s without writing", async (_label, patch) => {
    await expect(run("adjust_points", { ...valid, ...patch })).rejects.toBeInstanceOf(ToolInputError);
    expect(await query(`SELECT * FROM score_entries`)).toEqual([]);
  });

  it("records the acting admin and the trimmed reason", async () => {
    expect(await run("adjust_points", valid)).toEqual({
      done: "Awarded +50 pts to Sara Kim",
      reason: "Paced the Sunday long run",
    });
    expect(await query(`SELECT profile_id, action_key, points, note, created_by FROM score_entries`)).toEqual([
      { profile_id: MEMBER_ID, action_key: "admin_adjustment", points: 50, note: "Paced the Sunday long run", created_by: ADMIN_USER_ID },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/members/${MEMBER_ID}`);
  });

  it("accepts deductions and the ±10000 bounds, and explains a missing member", async () => {
    expect(await run("adjust_points", { ...valid, points: -20 })).toMatchObject({ done: "Deducted 20 pts from Sara Kim" });
    await run("adjust_points", { ...valid, points: 10_000 });
    await run("adjust_points", { ...valid, points: -10_000 });
    await run("adjust_points", { ...valid, reason: "x".repeat(300) });

    await expect(run("adjust_points", { ...valid, member_id: OTHER_ID })).rejects.toThrow(/find_members/);
  });

  it("shows the change and the reason on the approval card", async () => {
    expect(await summary("adjust_points", { ...valid, points: -20, reason: "Late" })).toBe(
      "Deduct 20 pts from Sara Kim: “Late”",
    );
    expect(await summary("adjust_points", valid)).toBe(
      "Award +50 pts to Sara Kim: “Paced the Sunday long run”",
    );
  });
});

describe("score actions", () => {
  it("keeps the ledger-only admin_adjustment action off the menu", async () => {
    await run("set_score_action", { key: "event_attendance", points: 20 });
    const keys = ((await run("list_score_actions", {})) as Row[]).map((action) => action.key);
    expect(keys).toEqual(["event_attendance"]);
  });

  it("changes one, adds one, and wants points for a new one", async () => {
    await expect(run("set_score_action", { key: "brought_cake", description: "Cake" })).rejects.toThrow("New actions need points.");
    expect(await run("set_score_action", { key: "brought_cake", points: 5, description: "Cake" })).toMatchObject({ key: "brought_cake" });
    await run("set_score_action", { key: "brought_cake", is_active: false });
    expect((await run("list_score_actions", {})) as Row[]).toContainEqual(
      expect.objectContaining({ key: "brought_cake", points: 5, description: "Cake", is_active: false }),
    );
  });

  it("refuses to edit admin_adjustment and points to adjust_points", async () => {
    await expect(run("set_score_action", { key: "admin_adjustment", points: 10 })).rejects.toThrow(
      /set per entry with adjust_points/,
    );
  });
});

describe("event capacity", () => {
  it.each([0, 10_001, 2.5, "lots", true])("rejects capacity %s", async (capacity) => {
    await expect(run("update_event", { slug: "loop-of-love", changes: { capacity } })).rejects.toBeInstanceOf(
      ToolInputError,
    );
    expect((await eventRow("loop-of-love")).capacity).toBe(2);
  });

  it("saves null as unlimited", async () => {
    await run("update_event", { slug: "loop-of-love", changes: { capacity: null }, apply_to_following_weeks: false });
    expect((await eventRow("loop-of-love")).capacity).toBeNull();
  });

  it("moves the waitlist up on this and the following weeks, then emails the promoted", async () => {
    const WEEK_2 = "55555555-5555-4555-8555-555555555555";
    const weekly = { recurrence: "weekly", series_slug: "loop-of-love" };
    await eventsWorld([
      { ...EVENT, ...weekly, capacity: 1 },
      { ...EVENT, ...weekly, id: WEEK_2, slug: "loop-of-love-20261219", event_date: "2026-12-19", title: "Special week", capacity: 1 },
    ]);
    await person(OTHER_ID, "Lena", "Ott");
    await put("event_registrations", { event_id: EVENT_ID, profile_id: MEMBER_ID });
    for (const id of [ADMIN_USER_ID, OTHER_ID]) await put("event_registrations", { event_id: EVENT_ID, profile_id: id, status: "waitlisted" });

    const result = await run("update_event", { slug: "loop-of-love", changes: { capacity: 30 } });
    // Only the changed field goes to the later weeks.
    expect(await eventRow("loop-of-love-20261219")).toMatchObject({ capacity: 30, title: "Special week" });
    expect(notifyPromotions).toHaveBeenCalledTimes(1);
    expect(notifyPromotions).toHaveBeenCalledWith(EVENT_ID);
    expect(await query(`SELECT 1 FROM event_registrations WHERE status = 'waitlisted'`)).toEqual([]);
    expect(result).toMatchObject({ movedUpFromWaitlist: 2, alsoUpdatedWeeks: ["loop-of-love-20261219"] });
  });

  it("doesn't touch the waitlist when the capacity didn't change", async () => {
    await put("event_registrations", { event_id: EVENT_ID, profile_id: MEMBER_ID, status: "waitlisted" });
    await run("update_event", { slug: "loop-of-love", changes: { title: "Loop of Love II" } });
    expect(await query(`SELECT status FROM event_registrations`)).toEqual([{ status: "waitlisted" }]);
  });

  it("creates events with a capacity", async () => {
    await run("create_event", {
      title: "New Run",
      slug: "new-run",
      excerpt: "A run.",
      cover: "/YRC/Community/IMG_2469.JPG",
      event_date: "2026-12-20",
      location: "Park",
      city: "Berlin",
      category: "training",
      capacity: 25,
    });
    expect((await eventRow("new-run")).capacity).toBe(25);
  });
});

// ---------------------------------------------------------------------------
// confirmation gating, through the real loop and the real tool map
// ---------------------------------------------------------------------------

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
function step(...content: LanguageModelV4Content[]): LanguageModelV4GenerateResult {
  const calls = content.some((c) => c.type === "tool-call");
  return { content, finishReason: { unified: calls ? "tool-calls" : "stop", raw: undefined }, usage, warnings: [] };
}
const say = (text: string): LanguageModelV4Content => ({ type: "text", text });
const callTool = (id: string, toolName: string, input: object): LanguageModelV4Content => ({
  type: "tool-call",
  toolCallId: id,
  toolName,
  input: JSON.stringify(input),
});
function playback(...steps: LanguageModelV4GenerateResult[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      if (i >= steps.length) throw new Error("model called more often than scripted");
      return steps[i++];
    },
  });
}

describe("confirmation gating", () => {
  const changes: [string, Record<string, unknown>][] = [
    ["register_member", { slug: "loop-of-love", member_id: MEMBER_ID }],
    ["cancel_registration", { slug: "loop-of-love", member_id: MEMBER_ID }],
    ["set_registration_status", { slug: "loop-of-love", member_id: MEMBER_ID, status: "confirmed" }],
    ["check_in_member", { slug: "loop-of-love", member_id: MEMBER_ID }],
    ["undo_check_in", { slug: "loop-of-love", member_id: MEMBER_ID }],
    ["adjust_points", { member_id: MEMBER_ID, points: 10, reason: "Helped out" }],
    ["update_event", { slug: "loop-of-love", changes: { capacity: 40 } }],
  ];

  it.each(changes)("%s pauses for the admin and runs nothing", async (name, input) => {
    const before = await everything();
    const result = await runAgentTurn({
      model: playback(step(callTool("c1", name, input))),
      instructions: "test",
      tools: agentLoopTools(ctx),
      history: [{ role: "user", content: "do it" }],
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.pending).toHaveLength(1);
    expect(result.pending[0]).toMatchObject({ id: "c1", name, input });
    expect(Object.values(actions).every((fn) => fn.mock.calls.length === 0)).toBe(true);
    expect(await everything()).toBe(before);
  });

  it("runs the registration once the admin confirms", async () => {
    actions.adminRegisterMember.mockResolvedValue({ ok: true, message: "Sara Kim registered" });
    const tools = agentLoopTools(ctx);
    const paused = await runAgentTurn({
      model: playback(step(callTool("c1", "register_member", { slug: "loop-of-love", member_id: MEMBER_ID }))),
      instructions: "test",
      tools,
      history: [{ role: "user", content: "register Sara for the Loop of Love" }],
    });
    if (!paused.ok) throw new Error(paused.error);
    expect(paused.pending[0].summary).toBe("Register Sara Kim for “Loop of Love” (2026-12-12)");
    expect(actions.adminRegisterMember).not.toHaveBeenCalled();

    const resumed = await runAgentTurn({
      model: playback(step(say("Sara is in."))),
      instructions: "test",
      tools,
      history: paused.messages,
      approvals: { c1: true },
    });
    expect(resumed.ok).toBe(true);
    expect(actions.adminRegisterMember).toHaveBeenCalledWith(EVENT_ID, MEMBER_ID, { confirm: false });
  });

  it("runs the member search straight away (read-only)", async () => {
    const result = await runAgentTurn({
      model: playback(step(callTool("r1", "find_members", { query: "sara" })), step(say("No one."))),
      instructions: "test",
      tools: agentLoopTools(ctx),
      history: [{ role: "user", content: "find sara" }],
    });
    expect(result.ok && result.pending).toEqual([]);
    expect(JSON.stringify(result.messages)).toContain("sara@example.com");
  });

  it("falls back to the tool name when a summary lookup fails", async () => {
    const result = await withoutDatabase(() =>
      runAgentTurn({
        model: playback(step(callTool("c1", "check_in_member", { slug: "loop-of-love", member_id: MEMBER_ID }))),
        instructions: "test",
        tools: agentLoopTools(ctx),
        history: [{ role: "user", content: "check her in" }],
      }),
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.pending[0].summary).toBe("check in member");
  });
});

// ---------------------------------------------------------------------------
// event drafts and edits: checks before the admin confirms, previews, writes
// ---------------------------------------------------------------------------

const TRAIL = {
  id: EVENT_ID,
  slug: "trail-session-20270109",
  title: "Trail Session",
  excerpt: "Hills and coffee.",
  cover: "/YRC/Events/trail-1.jpg",
  event_date: "2027-01-09",
  end_date: null,
  location: "Isar trails",
  city: "Munich",
  category: "trail",
  registration_url: null,
  recurrence: null,
  series_slug: null,
  start_time: "08:30:00",
  duration_minutes: 90,
  meeting_point: "Thalkirchen",
  finish_point: null,
  capacity: null,
  distance_km: 10,
  elevation_gain_m: null,
  route_notes: null,
  what_to_bring: null,
  coach_tips: null,
  overview: "**10 km** of trail.",
  gallery: [{ src: "/YRC/Events/trail-1.jpg", type: "image" }],
  body: "## Meet & move\n\n- **08:00** · **Meet:** say hi.\n- **08:30** · **Go:** run.",
  route_gpx_path: null,
  route_line: null,
  is_past: false,
};
const NEW_EVENT = {
  title: "Sunday Long Run",
  slug: "sunday-long-run-20270110",
  excerpt: "Twenty easy kilometres, then coffee.",
  cover: "/YRC/Events/IMG_1.jpg",
  event_date: "2027-01-10",
  location: "Tierpark",
  city: "Munich",
  category: "Long run",
};

/** A week of the weekly run "trail-session". */
const week = (date: string, more: Row = {}): Row => ({
  ...TRAIL,
  id: crypto.randomUUID(),
  slug: `trail-session-${date.replaceAll("-", "")}`,
  event_date: date,
  recurrence: "weekly",
  series_slug: "trail-session",
  ...more,
});

describe("create_event drafts", () => {
  it("previews the normalized draft with its issues, writing nothing", async () => {
    await eventsWorld([TRAIL]);
    const { summary, preview } = await prepare("create_event", { ...NEW_EVENT, start_time: "8:00", capacity: "20" });
    expect(summary).toBe("Create event “Sunday Long Run” on Sun 10 Jan 2027 (/events/sunday-long-run-20270110)");
    expect(preview).toMatchObject({
      kind: "event-create",
      dateLabel: "Sun 10 Jan 2027",
      draft: { category: "long-run", start_time: "08:00", capacity: 20, gallery: [], body: "", recurrence: null },
      issues: expect.arrayContaining(["No meeting point.", 'No "Explore the details" body.']),
    });
    expect(await eventRow(NEW_EVENT.slug)).toBeUndefined();
  });

  it("refuses a taken slug before the admin sees it, suggesting a free one", async () => {
    await eventsWorld([TRAIL, { ...TRAIL, id: OTHER_ID, slug: "sunday-long-run" }]);
    await expect(prepare("create_event", { ...NEW_EVENT, slug: "sunday-long-run" })).rejects.toThrow(
      'The slug "sunday-long-run" is already used by another event. Use another one, e.g. "sunday-long-run-20270110".',
    );
    await expect(prepare("create_event", { ...NEW_EVENT, slug: "trail-session-20270109" })).rejects.toThrow(
      /e\.g\. "trail-session-2-20270109"/,
    );
  });

  it("refuses a weekly run that starts in the past or would join another series", async () => {
    await eventsWorld([{ ...TRAIL, recurrence: "weekly", series_slug: "trail-session" }]);
    await expect(
      prepare("create_event", { ...NEW_EVENT, recurrence: "weekly", event_date: "2026-01-04", slug: "sunday-long-run-20260104" }),
    ).rejects.toThrow(/A weekly run can't start in the past \(2026-01-04\)/);
    await expect(
      prepare("create_event", { ...NEW_EVENT, recurrence: "weekly", slug: "trail-session-20270110" }),
    ).rejects.toThrow(/There's already a weekly series “trail-session”/);
    const { preview } = await prepare("create_event", { ...NEW_EVENT, recurrence: "Weekly" });
    expect(preview).toMatchObject({ draft: { recurrence: "weekly" } });
  });

  it("creates an event that is already over as past (added for its photos)", async () => {
    await eventsWorld([]);
    await run("create_event", { ...NEW_EVENT, event_date: "2026-01-04", slug: "sunday-long-run-20260104" });
    await run("create_event", NEW_EVENT);
    expect((await eventRow("sunday-long-run-20260104")).is_past).toBe(1);
    expect((await eventRow(NEW_EVENT.slug)).is_past).toBe(0);
  });

  it("uses a GPX uploaded in the chat: route columns, and the distance when none is given", async () => {
    await eventsWorld([]);
    const path = "routes/00000000-0000-4000-8000-000000000001.gpx";
    loadGpxRoute.mockResolvedValue({ path, line: [[11.5, 48.1], [11.6, 48.2]], km: 14.2 });
    const { preview } = await prepare("create_event", { ...NEW_EVENT, route_gpx_path: path });
    expect(preview).toMatchObject({ route: { action: "set", km: 14.2, points: 2 }, draft: { distance_km: 14.2 } });
    await run("create_event", { ...NEW_EVENT, route_gpx_path: path, distance_km: 13 });
    expect(await eventRow(NEW_EVENT.slug)).toMatchObject({ route_gpx_path: path, route_line: "[[11.5,48.1],[11.6,48.2]]", distance_km: 13 });

    loadGpxRoute.mockResolvedValue(null);
    await expect(prepare("create_event", { ...NEW_EVENT, slug: "other", route_gpx_path: path })).rejects.toThrow(/no readable GPX/);
  });

  it("saves with a QR token and links to the page and its admin page", async () => {
    await eventsWorld([]);
    const result = await run("create_event", { ...NEW_EVENT, recurrence: "weekly" });
    const made = await eventRow(NEW_EVENT.slug);
    expect(made).toMatchObject({ category: "long-run", recurrence: "weekly", series_slug: "sunday-long-run", body: "" });
    // Six weeks open at once, each with its own code.
    expect(await query(`SELECT count(*) AS n FROM events`)).toEqual([{ n: 6 }]);
    expect(await query(`SELECT count(DISTINCT token) AS n FROM event_checkin_tokens`)).toEqual([{ n: 6 }]);
    expect(result).toEqual({
      created: "sunday-long-run-20270110",
      url: "/events/sunday-long-run-20270110",
      admin_url: `/admin/events/${made.id}`,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/events/sunday-long-run-20270110");
  });

  it("words database refusals for the model", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await eventsWorld([]);
    await run("create_event", NEW_EVENT);
    await expect(run("create_event", NEW_EVENT)).rejects.toThrow("That slug is already taken. Choose another one.");
    spy.mockRestore();
  });
});

describe("update_event proposals", () => {
  it("shows only what really changes, before and after", async () => {
    await eventsWorld([TRAIL]);
    const { summary, preview } = await prepare("update_event", {
      slug: TRAIL.slug,
      changes: {
        start_time: "08:00",
        city: "Munich", // unchanged
        distance_km: 10, // "10.00" in the DB: unchanged
        add_to_gallery: [{ src: "/YRC/Events/trail-2.jpg" }],
      },
    });
    expect(summary).toBe("Update “Trail Session” (Sat 9 Jan 2027): start time, gallery");
    expect(preview).toMatchObject({
      kind: "event-update",
      slug: TRAIL.slug,
      changes: [
        { field: "start_time", before: "08:30", after: "08:00" },
        {
          field: "gallery",
          before: [{ src: "/YRC/Events/trail-1.jpg", type: "image" }],
          after: [
            { src: "/YRC/Events/trail-1.jpg", type: "image" },
            { src: "/YRC/Events/trail-2.jpg", type: "image" },
          ],
        },
      ],
      following: [],
    });
  });

  it("refuses a change that changes nothing (e.g. the time as get_event shows it)", async () => {
    await eventsWorld([TRAIL]);
    await expect(prepare("update_event", { slug: TRAIL.slug, changes: { start_time: "08:30:00", title: " Trail Session " } })).rejects.toThrow(
      "Nothing would change: “Trail Session” already has these values (see get_event).",
    );
  });

  it("takes changes as a JSON string or as top-level fields", async () => {
    await eventsWorld([TRAIL]);
    for (const input of [
      { slug: TRAIL.slug, changes: '{"title":"Trail Club"}' },
      { slug: TRAIL.slug, title: "Trail Club" },
    ]) {
      const { preview } = await prepare("update_event", input);
      expect(preview).toMatchObject({ changes: [{ field: "title", before: "Trail Session", after: "Trail Club" }] });
    }
  });

  it("checks dates against the event as it is", async () => {
    await eventsWorld([{ ...TRAIL, end_date: "2027-01-10" }]);
    await expect(prepare("update_event", { slug: TRAIL.slug, changes: { end_date: "2027-01-08" } })).rejects.toThrow(
      "end_date (2027-01-08) can't be before the event date (2027-01-09).",
    );
  });

  it("moves the end date with the start date, so the event keeps its length", async () => {
    await eventsWorld([{ ...TRAIL, end_date: "2027-01-10" }]);
    const earlier = await prepare("update_event", { slug: TRAIL.slug, changes: { event_date: "2027-01-02" } });
    expect(earlier.preview).toMatchObject({
      changes: [
        { field: "event_date", before: "2027-01-09", after: "2027-01-02" },
        { field: "end_date", before: "2027-01-10", after: "2027-01-03" },
      ],
    });
    // Both given: the admin's end date stands.
    const both = await prepare("update_event", { slug: TRAIL.slug, changes: { event_date: "2027-01-16", end_date: "2027-01-18" } });
    expect(both.preview).toMatchObject({ changes: [{ field: "event_date" }, { field: "end_date", after: "2027-01-18" }] });
  });

  it("sets is_past from the new dates when an event moves (and leaves it alone otherwise)", async () => {
    await eventsWorld([{ ...TRAIL, event_date: "2026-01-03", is_past: true }]);
    await run("update_event", { slug: TRAIL.slug, changes: { event_date: "2027-02-06" } });
    expect(await eventRow(TRAIL.slug)).toMatchObject({ event_date: "2027-02-06", is_past: 0 });
    await query(`UPDATE events SET is_past = 1`);
    await run("update_event", { slug: TRAIL.slug, changes: { title: "Trail Session (photos)" } });
    expect((await eventRow(TRAIL.slug)).is_past).toBe(1);
  });

  it("refuses making a one-off weekly when another weekly run has its slug's name", async () => {
    await eventsWorld([
      { ...TRAIL, id: OTHER_ID, slug: "trail-session-20270109", recurrence: null, series_slug: null },
      { ...TRAIL, slug: "trail-session-20270116", event_date: "2027-01-16", recurrence: "weekly", series_slug: "trail-session" },
    ]);
    await expect(prepare("update_event", { slug: "trail-session-20270109", changes: { recurrence: "weekly" } })).rejects.toThrow(
      /already a weekly series “trail-session”/,
    );
  });

  it("counts the later weeks from the week's new date", async () => {
    await eventsWorld([week("2027-01-09"), week("2027-01-16"), week("2027-01-23")]);
    const { preview } = await prepare("update_event", {
      slug: "trail-session-20270109",
      changes: { event_date: "2027-01-17", start_time: "08:00" },
    });
    expect(preview).toMatchObject({ following: ["trail-session-20270123"] });
  });

  it("names the later weeks of a weekly run that get the change too", async () => {
    await eventsWorld([week("2027-01-09"), week("2027-01-16"), week("2027-01-23")]);
    const { summary, preview } = await prepare("update_event", { slug: "trail-session-20270109", changes: { start_time: "08:00" } });
    expect(summary).toMatch(/\(and 2 later weeks\)/);
    expect(preview).toMatchObject({ following: ["trail-session-20270116", "trail-session-20270123"] });
    const alone = await prepare("update_event", {
      slug: "trail-session-20270109",
      changes: { start_time: "08:00" },
      apply_to_following_weeks: false,
    });
    expect(alone.preview).toMatchObject({ following: [] });
  });

  it("copies only the changed fields to later weeks, and keeps an edit to a week that is over on that week", async () => {
    await eventsWorld([week("2027-01-02", { is_past: true }), week("2027-01-09"), week("2027-01-16")]);
    const photos = { add_to_gallery: ["/YRC/Events/new.jpg"] };
    const past = await prepare("update_event", { slug: "trail-session-20270102", changes: photos });
    expect(past.preview).toMatchObject({ following: [] });
    const asked = await prepare("update_event", { slug: "trail-session-20270102", changes: photos, apply_to_following_weeks: "true" });
    expect(asked.preview).toMatchObject({ following: ["trail-session-20270109", "trail-session-20270116"] });
    // A new slug is per week: nothing to copy.
    const renamed = await prepare("update_event", { slug: "trail-session-20270109", changes: { slug: "trail-session-x-20270109" } });
    expect(renamed.preview).toMatchObject({ following: [] });

    const result = await run("update_event", { slug: "trail-session-20270109", changes: { start_time: "08:00" } });
    expect((await eventRow("trail-session-20270116")).start_time).toBe("08:00:00");
    expect(result).toMatchObject({ alsoUpdatedWeeks: ["trail-session-20270116"] });
    await run("update_event", { slug: "trail-session-20270109", changes: { start_time: "07:30" }, apply_to_following_weeks: "no" });
    expect((await eventRow("trail-session-20270116")).start_time).toBe("08:00:00");
  });

  it("refuses cover or gallery paths that aren't in the media library, checking only what's new", async () => {
    await eventsWorld([]);
    missingMedia.mockResolvedValue(["/YRC/Events/IMG_1.jpg"]);
    await expect(prepare("create_event", NEW_EVENT)).rejects.toThrow(
      "Not found in the media library: /YRC/Events/IMG_1.jpg. Use only paths from the attached files, from get_event or from get_journal_post; never make one up.",
    );
    missingMedia.mockClear();
    missingMedia.mockResolvedValue([]);
    await eventsWorld([TRAIL]);
    await prepare("update_event", { slug: TRAIL.slug, changes: { add_to_gallery: ["/YRC/Events/new.jpg"], start_time: "08:00" } });
    expect(missingMedia).toHaveBeenCalledWith(["/YRC/Events/new.jpg"]);
  });

  it("writes only the changed columns", async () => {
    await eventsWorld([TRAIL]);
    const before = { ...(await eventRow(TRAIL.slug)), updated_at: null };
    const result = await run("update_event", {
      slug: TRAIL.slug,
      changes: { start_time: "08:00", city: "Munich", remove_from_gallery: ["/YRC/Events/trail-1.jpg"] },
      apply_to_following_weeks: false,
    });
    const after = { ...(await eventRow(TRAIL.slug)), updated_at: null };
    expect(after).toEqual({ ...before, start_time: "08:00:00", gallery: "[]" });
    expect(result).toEqual({ updated: TRAIL.slug, url: `/events/${TRAIL.slug}`, fields: ["start_time", "gallery"] });
  });

  it("adds and removes the route", async () => {
    const path = "routes/00000000-0000-4000-8000-000000000001.gpx";
    loadGpxRoute.mockResolvedValue({ path, line: [[1, 2], [3, 4]], km: 9.8 });
    await eventsWorld([TRAIL]);
    const added = await prepare("update_event", { slug: TRAIL.slug, changes: { route_gpx_path: path } });
    // The event has a distance already: the route doesn't overwrite it.
    expect(added.preview).toMatchObject({ changes: [{ field: "route", before: null, after: "new GPX route (9.8 km)" }] });
    await expect(prepare("update_event", { slug: TRAIL.slug, changes: { remove_route: true } })).rejects.toThrow(/Nothing would change/);
    await eventsWorld([{ ...TRAIL, route_gpx_path: "routes/old.gpx", route_line: [[1, 2], [3, 4]] }]);
    await run("update_event", { slug: TRAIL.slug, changes: { remove_route: true } });
    expect(await eventRow(TRAIL.slug)).toMatchObject({ route_gpx_path: null, route_line: null });
  });
});

describe("get_event, duplicate_event, delete_event", () => {
  it("get_event gives times as HH:MM, links, later weeks and the issues to fix", async () => {
    await eventsWorld([{ ...TRAIL, gallery: [{ src: "/YRC/Events/clip.mp4", type: "video" }] }]);
    const result = (await run("get_event", { slug: TRAIL.slug })) as Row;
    expect(result).toMatchObject({
      start_time: "08:30",
      date_label: "Sat 9 Jan 2027",
      url: `/events/${TRAIL.slug}`,
      admin_url: `/admin/events/${EVENT_ID}`,
      has_route: false,
      later_weeks_in_series: [],
      issues: ["1 gallery video has no poster image (the gallery card needs a still)."],
    });
    expect(result).not.toHaveProperty("route_line");
  });

  it("duplicate_event checks the new slug, previews, and copies without the old series", async () => {
    await eventsWorld([{ ...TRAIL, end_date: "2027-01-10", recurrence: "weekly", series_slug: "trail-session" }]);
    await expect(
      prepare("duplicate_event", { slug: TRAIL.slug, new_slug: TRAIL.slug, new_event_date: "2027-02-06" }),
    ).rejects.toThrow(/already used/);
    const { summary } = await prepare("duplicate_event", { slug: TRAIL.slug, new_slug: "Trail Camp", new_event_date: "2027-02-06" });
    expect(summary).toBe("Copy “Trail Session” to Sat 6 – Sun 7 Feb 2027 as /events/trail-camp");
    await run("duplicate_event", { slug: TRAIL.slug, new_slug: "trail-camp", new_event_date: "2027-02-06" });
    // A copy of a weekly run is a one-off unless asked for.
    expect(await eventRow("trail-camp")).toMatchObject({
      event_date: "2027-02-06",
      end_date: "2027-02-07",
      is_past: 0,
      recurrence: null,
      series_slug: null,
      gallery: JSON.stringify(TRAIL.gallery),
    });
    const weekly = await prepare("duplicate_event", { slug: TRAIL.slug, new_slug: "trail-camp-20270206", new_event_date: "2027-02-06", weekly: true });
    expect(weekly.preview).toMatchObject({ kind: "event-duplicate", to: { slug: "trail-camp-20270206", weekly: true } });
    await expect(
      prepare("duplicate_event", { slug: TRAIL.slug, new_slug: "trail-session-20270206", new_event_date: "2027-02-06", weekly: true }),
    ).rejects.toThrow(/already a weekly series/);
    await expect(
      prepare("duplicate_event", { slug: TRAIL.slug, new_slug: "trail-camp-20260103", new_event_date: "2026-01-03", weekly: true }),
    ).rejects.toThrow(/can't start in the past/);
  });

  it("delete_event refuses the newest week of a weekly run alone (the site would add it back)", async () => {
    await eventsWorld([week("2027-01-09"), week("2027-01-16")]);
    await expect(prepare("delete_event", { slug: "trail-session-20270116" })).rejects.toThrow(/newest week of its weekly run/);
    await expect(run("delete_event", { slug: "trail-session-20270116" })).rejects.toThrow(/newest week/);
    await expect(prepare("delete_event", { slug: "trail-session-20270109" })).resolves.toMatchObject({ preview: { kind: "event-delete" } });
    // The run ended (the week before isn't weekly any more): it sticks.
    await eventsWorld([week("2027-01-09", { recurrence: null }), week("2027-01-16", { recurrence: null })]);
    await expect(run("delete_event", { slug: "trail-session-20270116" })).resolves.toEqual({ deleted: "trail-session-20270116" });
  });

  it("delete_event says how many registrations and check-ins go with it", async () => {
    await eventsWorld([TRAIL]);
    await put("event_registrations", { event_id: EVENT_ID, profile_id: MEMBER_ID });
    await put("event_registrations", { event_id: EVENT_ID, profile_id: ADMIN_USER_ID, status: "waitlisted" });
    await put("event_attendance", { event_id: EVENT_ID, profile_id: MEMBER_ID });
    const { summary, preview } = await prepare("delete_event", { slug: TRAIL.slug });
    expect(summary).toBe("DELETE “Trail Session” (Sat 9 Jan 2027) with 2 registrations and 1 check-in. Irreversible.");
    expect(preview).toMatchObject({ kind: "event-delete", registrations: 2, checkIns: 1 });
  });
});
