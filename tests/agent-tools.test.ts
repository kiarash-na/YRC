import type { LanguageModelV4Content, LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Agent's member / participant / capacity tools against a fake
 * service-role client (no database, no network) and mocked admin actions:
 * input validation, what reaches the database, and that every change-making
 * tool waits for the admin's confirmation.
 */

// ---------------------------------------------------------------------------
// fakes (hoisted: vi.mock factories run before the imports below)
// ---------------------------------------------------------------------------

type Call = { kind: "from" | "rpc"; name: string; args?: unknown; ops: [string, unknown[]][] };
type Result = { data: unknown; error: { code?: string; message?: string } | null };

const db = vi.hoisted(() => {
  const calls: Call[] = [];
  let handler: (call: Call) => Result = () => ({ data: null, error: null });
  // A PostgREST builder: every method chains and is recorded; awaiting it
  // asks the handler for the result of the whole recorded query.
  const builder = (call: Call): unknown => {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") {
            return (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
              Promise.resolve()
                .then(() => handler(call))
                .then(resolve, reject);
          }
          return (...args: unknown[]) => {
            call.ops.push([String(prop), args]);
            return proxy;
          };
        },
      },
    );
    return proxy;
  };
  const record = (call: Call) => {
    calls.push(call);
    return builder(call);
  };
  return {
    calls,
    client: {
      from: (name: string) => record({ kind: "from", name, ops: [] }),
      rpc: (name: string, args?: unknown) => record({ kind: "rpc", name, args, ops: [] }),
    },
    setHandler(h: (call: Call) => Result) {
      handler = h;
    },
  };
});

const actions = vi.hoisted(() => ({
  adminRegisterMember: vi.fn(),
  adminCancelRegistration: vi.fn(),
  adminSetRegistrationStatus: vi.fn(),
  adminCheckIn: vi.fn(),
  adminUndoCheckIn: vi.fn(),
}));
const notifyPromotions = vi.hoisted(() => vi.fn(async () => 0));
const applyToFollowingWeeks = vi.hoisted(() => vi.fn(async (): Promise<string[]> => []));
const getAuthEmails = vi.hoisted(() => vi.fn(async () => new Map<string, string | null>()));
const revalidatePath = vi.hoisted(() => vi.fn());
const loadGpxRoute = vi.hoisted(() => vi.fn());
const missingMedia = vi.hoisted(() => vi.fn(async (): Promise<string[]> => []));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));
vi.mock("@/lib/actions/participants-admin", () => actions);
vi.mock("@/lib/event-emails", () => ({ notifyPromotions }));
vi.mock("@/lib/admin-users", () => ({ getAuthEmails }));
vi.mock("@/lib/event-series", () => ({
  applyToFollowingWeeks,
  isSharedColumn: (column: string) => !["slug", "event_date", "end_date"].includes(column),
  openWeeklyDates: vi.fn(async () => {}),
}));
vi.mock("@/lib/agent/media-check", () => ({ missingMedia }));
vi.mock("@/lib/newsletter", () => ({ NewsletterError: class NewsletterError extends Error {} }));
vi.mock("@/lib/event-route", () => ({ loadGpxRoute }));

import { runAgentTurn } from "@/lib/agent/loop";
import { AGENT_TOOLS, agentLoopTools, ToolInputError } from "@/lib/agent/tools";

// ---------------------------------------------------------------------------
// fixtures + helpers
// ---------------------------------------------------------------------------

const EVENT_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const WALK_IN_ID = "44444444-4444-4444-8444-444444444444";
const ADMIN_USER_ID = "99999999-9999-4999-8999-999999999999";
const ctx = { seatId: "seat-1", userId: ADMIN_USER_ID };

const EVENT = {
  id: EVENT_ID,
  slug: "loop-of-love",
  title: "Loop of Love",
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

/** Arguments of the first recorded builder call named `op`. */
const opArgs = (call: Call | undefined, op: string) => call?.ops.find(([name]) => name === op)?.[1];
const callsTo = (name: string) => db.calls.filter((c) => c.name === name);

const profile = (id: string, first: string, last: string) => ({
  id,
  first_name: first,
  last_name: last,
  avatar_url: null,
});

/** Default world: one event, one named member; everything else empty. */
function defaultHandler(call: Call): Result {
  if (call.kind === "from" && call.name === "events") {
    const slug = (opArgs(call, "eq") as [string, string] | undefined)?.[1];
    if (opArgs(call, "update")) return { data: [], error: null };
    return { data: slug === EVENT.slug ? EVENT : null, error: null };
  }
  if (call.kind === "from" && call.name === "profiles") {
    const id = (opArgs(call, "eq") as [string, string] | undefined)?.[1];
    return { data: id === MEMBER_ID ? { first_name: "Sara", last_name: "Kim" } : null, error: null };
  }
  return { data: null, error: null };
}

beforeEach(() => {
  db.calls.length = 0;
  db.setHandler(defaultHandler);
  vi.clearAllMocks();
  applyToFollowingWeeks.mockResolvedValue([]);
  missingMedia.mockResolvedValue([]);
  getAuthEmails.mockResolvedValue(new Map());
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
  const rows = [
    {
      id: MEMBER_ID,
      first_name: "Sara",
      last_name: "Kim",
      city: "Berlin",
      country: "DE",
      email: "sara@example.com",
      banned_until: null,
      is_admin: true,
      total_points: 120,
      registrations: 4,
      check_ins: 3,
    },
    {
      id: OTHER_ID,
      first_name: "Sara",
      last_name: "Lee",
      city: "Hamburg",
      country: "DE",
      email: "strava-123@strava.yasrise.run",
      banned_until: "2999-01-01T00:00:00Z",
      is_admin: false,
      total_points: null,
      registrations: 0,
      check_ins: 0,
    },
  ];

  it("strips filter syntax, searches the longest word and keeps rows matching every word", async () => {
    db.setHandler((call) => (call.name === "admin_members" ? { data: rows, error: null } : defaultHandler(call)));
    const result = (await run("find_members", { query: 'kim, (sara)*:"' })) as { members: unknown[] };
    const [search] = callsTo("admin_members");
    const filter = opArgs(search, "or")?.[0] as string;
    expect(filter).toBe(
      "first_name.ilike.*sara*,last_name.ilike.*sara*,email.ilike.*sara*,city.ilike.*sara*",
    );
    expect(result.members).toEqual([
      {
        id: MEMBER_ID,
        name: "Sara Kim",
        email: "sara@example.com",
        city: "Berlin",
        points: 120,
        registrations: 4,
        check_ins: 3,
        is_admin: true,
        blocked: false,
      },
    ]);
  });

  it("hides Strava placeholder emails and flags blocked accounts", async () => {
    db.setHandler((call) => (call.name === "admin_members" ? { data: rows, error: null } : defaultHandler(call)));
    const result = (await run("find_members", { query: "Lee" })) as { members: Record<string, unknown>[] };
    expect(result.members).toHaveLength(1);
    expect(result.members[0]).toMatchObject({ id: OTHER_ID, email: null, blocked: true, points: 0 });
  });

  it("caps the list at 20 and says there are more", async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...rows[0], id: `${i}`, last_name: `Kim ${i}` }));
    db.setHandler((call) => (call.name === "admin_members" ? { data: many, error: null } : defaultHandler(call)));
    const result = (await run("find_members", { query: "kim" })) as { members: unknown[]; note?: string };
    expect(result.members).toHaveLength(20);
    expect(result.note).toMatch(/25 match/);
  });

  it("needs at least two letters and never sends raw database errors to the model", async () => {
    await expect(run("find_members", { query: "a" })).rejects.toBeInstanceOf(ToolInputError);
    await expect(run("find_members", { query: "%," })).rejects.toBeInstanceOf(ToolInputError);
    expect(callsTo("admin_members")).toHaveLength(0);

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.setHandler(() => ({ data: null, error: { code: "PGRST202", message: "function public.admin_members secret" } }));
    const error = await run("find_members", { query: "sara" }).catch((e: unknown) => e);
    spy.mockRestore();
    expect(error).toBeInstanceOf(ToolInputError);
    expect((error as Error).message).not.toMatch(/admin_members/);
  });
});

describe("existing read tools keep their output", () => {
  it("list_members: same fields and name search, plus the member id", async () => {
    db.setHandler((call) => {
      if (call.name === "profiles") {
        return {
          data: [
            {
              id: MEMBER_ID,
              first_name: "Sara",
              last_name: "O'Brien",
              city: "Berlin",
              country: "DE",
              strava_athlete_id: 7,
              leaderboard_opt_out: false,
              created_at: "2026-01-01T00:00:00Z",
            },
          ],
          error: null,
        };
      }
      if (call.name === "profile_scores") return { data: [{ profile_id: MEMBER_ID, total_points: 7 }], error: null };
      return defaultHandler(call);
    });
    const result = await run("list_members", { search: "O'Brien" });
    expect(opArgs(callsTo("profiles")[0], "or")?.[0]).toBe("first_name.ilike.%O'Brien%,last_name.ilike.%O'Brien%");
    expect(result).toEqual([
      {
        id: MEMBER_ID,
        name: "Sara O'Brien",
        city: "Berlin",
        country: "DE",
        strava_linked: true,
        points: 7,
        hidden_from_leaderboard: false,
        joined: "2026-01-01T00:00:00Z",
      },
    ]);
  });

  it("list_events: same fields, plus capacity and confirmed / waitlisted counts", async () => {
    const row = {
      id: EVENT_ID,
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
      capacity: null,
    };
    db.setHandler((call) => {
      if (call.name === "events") return { data: [row], error: null };
      if (call.name === "event_participant_counts") {
        return { data: [{ event_id: EVENT_ID, registered: 4, waitlisted: 1 }], error: null };
      }
      return defaultHandler(call);
    });
    const { id: _id, ...kept } = row;
    void _id;
    expect(await run("list_events", {})).toEqual([{ ...kept, capacity: "unlimited", confirmed: 4, waitlisted: 1 }]);
  });
});

describe("list_event_people", () => {
  it("splits confirmed, waitlist (in order), checked-in and walk-ins, with capacity and counts", async () => {
    const registrations = [
      { profile_id: MEMBER_ID, created_at: "2026-12-01T10:00:00Z", status: "confirmed", added_by: null, profiles: profile(MEMBER_ID, "Sara", "Kim") },
      { profile_id: OTHER_ID, created_at: "2026-12-01T11:00:00Z", status: "waitlisted", added_by: ADMIN_USER_ID, profiles: profile(OTHER_ID, "Lena", "Ott") },
      { profile_id: "w2", created_at: "2026-12-01T12:00:00Z", status: "waitlisted", added_by: null, profiles: profile("w2", "Max", "Ray") },
    ];
    const attendance = [
      { profile_id: MEMBER_ID, checked_in_at: "2026-12-12T08:00:00Z", checked_in_by: ADMIN_USER_ID, profiles: profile(MEMBER_ID, "Sara", "Kim") },
      { profile_id: WALK_IN_ID, checked_in_at: "2026-12-12T08:05:00Z", checked_in_by: null, profiles: profile(WALK_IN_ID, "Walk", "In") },
    ];
    db.setHandler((call) => {
      if (call.name === "event_registrations") return { data: registrations, error: null };
      if (call.name === "event_attendance") return { data: attendance, error: null };
      return defaultHandler(call);
    });
    getAuthEmails.mockResolvedValue(
      new Map([
        [MEMBER_ID, "sara@example.com"],
        [OTHER_ID, "strava-9@strava.yasrise.run"],
      ]),
    );

    const people = (await run("list_event_people", { slug: "loop-of-love" })) as Record<string, unknown>;
    expect(opArgs(callsTo("event_registrations")[0], "select")?.[0]).toContain("status");
    expect(opArgs(callsTo("event_attendance")[0], "select")?.[0]).toContain("checked_in_by");

    expect(people).toMatchObject({
      event: { slug: "loop-of-love", title: "Loop of Love", date: "2026-12-12", is_past: false },
      capacity: 2,
      spots_left: 1,
      counts: { registered: 3, confirmed: 1, waitlisted: 2, checked_in: 2, walk_ins: 1 },
    });
    expect(people.counts).not.toHaveProperty("no_shows");

    // The original lists stay: every registration and every check-in, { name, at } first.
    expect(people.registered).toEqual([
      { name: "Sara Kim", at: "2026-12-01T10:00:00Z", member_id: MEMBER_ID, status: "confirmed" },
      { name: "Lena Ott", at: "2026-12-01T11:00:00Z", member_id: OTHER_ID, status: "waitlisted", waitlist_position: 1 },
      { name: "Max Ray", at: "2026-12-01T12:00:00Z", member_id: "w2", status: "waitlisted", waitlist_position: 2 },
    ]);
    expect(people.checked_in).toEqual([
      { name: "Sara Kim", at: "2026-12-12T08:00:00Z", member_id: MEMBER_ID, manual: true, walk_in: false },
      { name: "Walk In", at: "2026-12-12T08:05:00Z", member_id: WALK_IN_ID, manual: false, walk_in: true },
    ]);

    expect(people.confirmed).toEqual([
      expect.objectContaining({ member_id: MEMBER_ID, name: "Sara Kim", email: "sara@example.com", checked_in: true }),
    ]);
    expect(people.waitlisted).toEqual([
      expect.objectContaining({ position: 1, member_id: OTHER_ID, email: null, added_by_admin: true }),
      expect.objectContaining({ position: 2, member_id: "w2", added_by_admin: false }),
    ]);
    expect(people.walk_ins).toEqual([
      { member_id: WALK_IN_ID, name: "Walk In", email: null, at: "2026-12-12T08:05:00Z", manual: false },
    ]);
  });

  it("says unlimited when there's no capacity, and counts no-shows once it's over", async () => {
    db.setHandler((call) =>
      call.name === "events"
        ? { data: { ...EVENT, capacity: null, is_past: true }, error: null }
        : call.name === "event_registrations"
          ? {
              data: [{ profile_id: MEMBER_ID, created_at: "2026-12-01T10:00:00Z", status: "confirmed", added_by: null, profiles: profile(MEMBER_ID, "Sara", "Kim") }],
              error: null,
            }
          : { data: [], error: null },
    );
    const people = (await run("list_event_people", { slug: "loop-of-love" })) as Record<string, unknown>;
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
    expect(await tool("register_member").summarize({ slug: "loop-of-love", member_id: MEMBER_ID })).toBe(
      "Register Sara Kim for “Loop of Love” (2026-12-12)",
    );
    expect(
      await tool("register_member").summarize({ slug: "loop-of-love", member_id: MEMBER_ID, confirm_over_capacity: true }),
    ).toMatch(/confirmed even if full$/);
    expect(await tool("cancel_registration").summarize({ slug: "loop-of-love", member_id: OTHER_ID })).toBe(
      `Remove unknown member ${OTHER_ID} from “Loop of Love” (2026-12-12)`,
    );
    expect(
      await tool("set_registration_status").summarize({ slug: "loop-of-love", member_id: MEMBER_ID, status: "confirmed" }),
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
    expect(callsTo("admin_adjust_points")).toHaveLength(0);
  });

  it("records the acting admin and the trimmed reason", async () => {
    db.setHandler((call) =>
      call.name === "admin_adjust_points" ? { data: { status: "adjusted", points: 50 }, error: null } : defaultHandler(call),
    );
    expect(await run("adjust_points", valid)).toEqual({
      done: "Awarded +50 pts to Sara Kim",
      reason: "Paced the Sunday long run",
    });
    expect(callsTo("admin_adjust_points")[0].args).toEqual({
      p_profile_id: MEMBER_ID,
      p_points: 50,
      p_note: "Paced the Sunday long run",
      p_admin_id: ADMIN_USER_ID,
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/members/${MEMBER_ID}`);
  });

  it("accepts deductions and the ±10000 bounds, and explains a missing member", async () => {
    db.setHandler((call) =>
      call.name === "admin_adjust_points" ? { data: { status: "adjusted" }, error: null } : defaultHandler(call),
    );
    expect(await run("adjust_points", { ...valid, points: -20 })).toMatchObject({ done: "Deducted 20 pts from Sara Kim" });
    await run("adjust_points", { ...valid, points: 10_000 });
    await run("adjust_points", { ...valid, points: -10_000 });
    await run("adjust_points", { ...valid, reason: "x".repeat(300) });

    db.setHandler((call) =>
      call.name === "admin_adjust_points" ? { data: { status: "no_profile" }, error: null } : defaultHandler(call),
    );
    await expect(run("adjust_points", valid)).rejects.toThrow(/find_members/);
  });

  it("shows the change and the reason on the approval card", async () => {
    expect(await tool("adjust_points").summarize({ ...valid, points: -20, reason: "Late" })).toBe(
      "Deduct 20 pts from Sara Kim: “Late”",
    );
    expect(await tool("adjust_points").summarize(valid)).toBe(
      "Award +50 pts to Sara Kim: “Paced the Sunday long run”",
    );
  });
});

describe("score actions", () => {
  it("keeps the ledger-only admin_adjustment action off the menu", async () => {
    db.setHandler(() => ({ data: [], error: null }));
    await run("list_score_actions", {});
    expect(opArgs(callsTo("score_actions")[0], "neq")).toEqual(["key", "admin_adjustment"]);
  });

  it("refuses to edit admin_adjustment and points to adjust_points", async () => {
    await expect(run("set_score_action", { key: "admin_adjustment", points: 10 })).rejects.toThrow(
      /set per entry with adjust_points/,
    );
    expect(db.calls).toHaveLength(0);
  });
});

describe("event capacity", () => {
  it.each([0, 10_001, 2.5, "lots", true])("rejects capacity %s", async (capacity) => {
    await expect(run("update_event", { slug: "loop-of-love", changes: { capacity } })).rejects.toBeInstanceOf(
      ToolInputError,
    );
    expect(db.calls.some((c) => opArgs(c, "update"))).toBe(false);
  });

  it("saves null as unlimited", async () => {
    await run("update_event", { slug: "loop-of-love", changes: { capacity: null }, apply_to_following_weeks: false });
    const update = db.calls.find((c) => opArgs(c, "update"));
    expect(opArgs(update, "update")?.[0]).toMatchObject({ capacity: null });
  });

  it("moves the waitlist up on this and the following weeks, then emails the promoted", async () => {
    const WEEK_2 = "55555555-5555-4555-8555-555555555555";
    applyToFollowingWeeks.mockResolvedValue(["loop-of-love-20261219"]);
    db.setHandler((call) => {
      if (call.kind === "rpc" && call.name === "promote_waitlist") {
        const id = (call.args as { p_event_id: string }).p_event_id;
        return { data: id === EVENT_ID ? 2 : 0, error: null };
      }
      if (call.name === "events" && opArgs(call, "in")) return { data: [{ id: WEEK_2 }], error: null };
      // laterWeeks: the series' upcoming weeks after this one.
      if (call.name === "events" && opArgs(call, "gt")) return { data: [{ slug: "loop-of-love-20261219" }], error: null };
      if (call.name === "events" && !opArgs(call, "update")) {
        return { data: { ...EVENT, series_slug: "loop-of-love", recurrence: "weekly" }, error: null };
      }
      return defaultHandler(call);
    });

    const result = await run("update_event", { slug: "loop-of-love", changes: { capacity: 30 } });
    const update = db.calls.find((c) => opArgs(c, "update"));
    expect(opArgs(update, "update")?.[0]).toMatchObject({ capacity: 30 });
    // Only the changed field goes to the later weeks.
    expect(applyToFollowingWeeks).toHaveBeenCalledWith(EVENT_ID, ["capacity"]);
    expect(callsTo("promote_waitlist").map((c) => c.args)).toEqual([{ p_event_id: EVENT_ID }, { p_event_id: WEEK_2 }]);
    expect(notifyPromotions).toHaveBeenCalledTimes(1);
    expect(notifyPromotions).toHaveBeenCalledWith(EVENT_ID);
    expect(result).toMatchObject({ movedUpFromWaitlist: 2, alsoUpdatedWeeks: ["loop-of-love-20261219"] });
  });

  it("doesn't touch the waitlist when neither capacity nor other weeks changed", async () => {
    await run("update_event", { slug: "loop-of-love", changes: { title: "Loop of Love II" } });
    expect(callsTo("promote_waitlist")).toHaveLength(0);
  });

  it("creates events with a capacity", async () => {
    db.setHandler((call) =>
      call.name === "events" && opArgs(call, "insert") ? { data: { id: EVENT_ID, slug: "new-run" }, error: null } : defaultHandler(call),
    );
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
    const insert = db.calls.find((c) => c.name === "events" && opArgs(c, "insert"));
    expect(opArgs(insert, "insert")?.[0]).toMatchObject({ capacity: 25 });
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
    expect(db.calls.some((c) => c.kind === "rpc" || opArgs(c, "update") || opArgs(c, "insert"))).toBe(false);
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
    db.setHandler((call) => (call.name === "admin_members" ? { data: [], error: null } : defaultHandler(call)));
    const result = await runAgentTurn({
      model: playback(step(callTool("r1", "find_members", { query: "sara" })), step(say("No one."))),
      instructions: "test",
      tools: agentLoopTools(ctx),
      history: [{ role: "user", content: "find sara" }],
    });
    expect(result.ok && result.pending).toEqual([]);
    expect(callsTo("admin_members")).toHaveLength(1);
  });

  it("falls back to the tool name when a summary lookup fails", async () => {
    db.setHandler(() => {
      throw new Error("db down");
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAgentTurn({
      model: playback(step(callTool("c1", "check_in_member", { slug: "loop-of-love", member_id: MEMBER_ID }))),
      instructions: "test",
      tools: agentLoopTools(ctx),
      history: [{ role: "user", content: "check her in" }],
    });
    spy.mockRestore();
    if (!result.ok) throw new Error(result.error);
    expect(result.pending[0].summary).toBe("check in member");
  });
});

// ---------------------------------------------------------------------------
// event drafts and edits: checks before the admin confirms, previews, writes
// ---------------------------------------------------------------------------

const NEW_ID = "66666666-6666-4666-8666-666666666666";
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
  distance_km: "10.00",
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
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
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

type Row = Record<string, unknown>;
/** A small events table: lookups by slug, later weeks of a series, writes recorded. */
function eventsWorld(rows: Row[], extra: (call: Call) => Result | undefined = () => undefined) {
  db.setHandler((call) => {
    const special = extra(call);
    if (special) return special;
    if (call.kind === "from" && call.name === "events") {
      const insert = opArgs(call, "insert")?.[0] as Row | undefined;
      if (insert) return { data: { id: NEW_ID, slug: insert.slug }, error: null };
      if (opArgs(call, "update")) return { data: [], error: null };
      const eqs = call.ops.filter(([n]) => n === "eq").map(([, a]) => a as [string, unknown]);
      const bySlug = eqs.find(([k]) => k === "slug");
      if (bySlug) return { data: rows.find((r) => r.slug === bySlug[1]) ?? null, error: null };
      const series = eqs.find(([k]) => k === "series_slug");
      if (series && String(opArgs(call, "select")?.[0]).includes("recurrence")) {
        // Newest weeks first (the delete check).
        const weeks = rows.filter((r) => r.series_slug === series[1]);
        weeks.sort((a, b) => String(b.event_date).localeCompare(String(a.event_date)));
        return { data: weeks.map((r) => ({ id: r.id, recurrence: r.recurrence ?? null })), error: null };
      }
      if (series) {
        const after = String(opArgs(call, "gt")?.[1] ?? "");
        return {
          data: rows.filter((r) => r.series_slug === series[1] && String(r.event_date) > after).map((r) => ({ slug: r.slug })),
          error: null,
        };
      }
      return { data: [], error: null };
    }
    if (call.name === "event_registrations" || call.name === "event_attendance") {
      return { data: null, error: null, count: call.name === "event_registrations" ? 12 : 1 } as Result;
    }
    return { data: null, error: null };
  });
}
const prepare = (name: string, input: Record<string, unknown>) => tool(name).prepare!(input);
const writes = (op: "insert" | "update") =>
  db.calls.filter((c) => c.name === "events" && opArgs(c, op)).map((c) => opArgs(c, op)?.[0] as Row);

describe("create_event drafts", () => {
  it("previews the normalized draft with its issues, writing nothing", async () => {
    eventsWorld([TRAIL]);
    const { summary, preview } = await prepare("create_event", { ...NEW_EVENT, start_time: "8:00", capacity: "20" });
    expect(summary).toBe("Create event “Sunday Long Run” on Sun 10 Jan 2027 (/events/sunday-long-run-20270110)");
    expect(preview).toMatchObject({
      kind: "event-create",
      dateLabel: "Sun 10 Jan 2027",
      draft: { category: "long-run", start_time: "08:00", capacity: 20, gallery: [], body: "", recurrence: null },
      issues: expect.arrayContaining(["No meeting point.", 'No "Explore the details" body.']),
    });
    expect(writes("insert")).toEqual([]);
  });

  it("refuses a taken slug before the admin sees it, suggesting a free one", async () => {
    eventsWorld([TRAIL, { ...TRAIL, id: OTHER_ID, slug: "sunday-long-run" }]);
    await expect(prepare("create_event", { ...NEW_EVENT, slug: "sunday-long-run" })).rejects.toThrow(
      'The slug "sunday-long-run" is already used by another event. Use another one, e.g. "sunday-long-run-20270110".',
    );
    await expect(prepare("create_event", { ...NEW_EVENT, slug: "trail-session-20270109" })).rejects.toThrow(
      /e\.g\. "trail-session-2-20270109"/,
    );
  });

  it("refuses a weekly run that starts in the past or would join another series", async () => {
    eventsWorld([{ ...TRAIL, recurrence: "weekly", series_slug: "trail-session" }]);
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
    eventsWorld([]);
    await run("create_event", { ...NEW_EVENT, event_date: "2026-01-04", slug: "sunday-long-run-20260104" });
    await run("create_event", NEW_EVENT);
    expect(writes("insert").map((r) => r.is_past)).toEqual([true, false]);
  });

  it("uses a GPX uploaded in the chat: route columns, and the distance when none is given", async () => {
    eventsWorld([]);
    const path = "routes/00000000-0000-4000-8000-000000000001.gpx";
    loadGpxRoute.mockResolvedValue({ path, line: [[11.5, 48.1], [11.6, 48.2]], km: 14.2 });
    const { preview } = await prepare("create_event", { ...NEW_EVENT, route_gpx_path: path });
    expect(preview).toMatchObject({ route: { action: "set", km: 14.2, points: 2 }, draft: { distance_km: 14.2 } });
    await run("create_event", { ...NEW_EVENT, route_gpx_path: path, distance_km: 13 });
    expect(writes("insert")[0]).toMatchObject({ route_gpx_path: path, route_line: [[11.5, 48.1], [11.6, 48.2]], distance_km: 13 });

    loadGpxRoute.mockResolvedValue(null);
    await expect(prepare("create_event", { ...NEW_EVENT, route_gpx_path: path })).rejects.toThrow(/no readable GPX/);
  });

  it("saves with a QR token and links to the page and its admin page", async () => {
    eventsWorld([]);
    const result = await run("create_event", { ...NEW_EVENT, recurrence: "weekly" });
    expect(writes("insert")[0]).toMatchObject({ category: "long-run", recurrence: "weekly", body: "" });
    expect(callsTo("event_checkin_tokens")).toHaveLength(1);
    expect(result).toEqual({
      created: "sunday-long-run-20270110",
      url: "/events/sunday-long-run-20270110",
      admin_url: `/admin/events/${NEW_ID}`,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/events/sunday-long-run-20270110");
  });

  it("words database refusals for the model and says when the QR token is missing", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    eventsWorld([], (call) =>
      call.name === "events" && opArgs(call, "insert") ? { data: null, error: { code: "23505", message: "dup" } } : undefined,
    );
    await expect(run("create_event", NEW_EVENT)).rejects.toThrow("That slug is already taken. Choose another one.");
    eventsWorld([], (call) =>
      call.name === "event_checkin_tokens" ? { data: null, error: { code: "42501", message: "denied" } } : undefined,
    );
    expect(await run("create_event", NEW_EVENT)).toMatchObject({ warning: expect.stringMatching(/No QR check-in code/) });
    spy.mockRestore();
  });
});

describe("update_event proposals", () => {
  it("shows only what really changes, before and after", async () => {
    eventsWorld([TRAIL]);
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
    eventsWorld([TRAIL]);
    await expect(prepare("update_event", { slug: TRAIL.slug, changes: { start_time: "08:30:00", title: " Trail Session " } })).rejects.toThrow(
      "Nothing would change: “Trail Session” already has these values (see get_event).",
    );
  });

  it("takes changes as a JSON string or as top-level fields", async () => {
    eventsWorld([TRAIL]);
    for (const input of [
      { slug: TRAIL.slug, changes: '{"title":"Trail Club"}' },
      { slug: TRAIL.slug, title: "Trail Club" },
    ]) {
      const { preview } = await prepare("update_event", input);
      expect(preview).toMatchObject({ changes: [{ field: "title", before: "Trail Session", after: "Trail Club" }] });
    }
  });

  it("checks dates against the event as it is", async () => {
    eventsWorld([{ ...TRAIL, end_date: "2027-01-10" }]);
    await expect(prepare("update_event", { slug: TRAIL.slug, changes: { end_date: "2027-01-08" } })).rejects.toThrow(
      "end_date (2027-01-08) can't be before the event date (2027-01-09).",
    );
  });

  it("moves the end date with the start date, so the event keeps its length", async () => {
    eventsWorld([{ ...TRAIL, end_date: "2027-01-10" }]);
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
    eventsWorld([{ ...TRAIL, event_date: "2026-01-03", is_past: true }]);
    await run("update_event", { slug: TRAIL.slug, changes: { event_date: "2027-02-06" } });
    expect(writes("update")[0]).toMatchObject({ event_date: "2027-02-06", is_past: false });
    db.calls.length = 0;
    await run("update_event", { slug: TRAIL.slug, changes: { title: "Trail Session (photos)" } });
    expect(writes("update")[0]).not.toHaveProperty("is_past");
  });

  it("refuses making a one-off weekly when another weekly run has its slug's name", async () => {
    eventsWorld([
      { ...TRAIL, id: "copy", slug: "trail-session-20270109", recurrence: null, series_slug: null },
      { ...TRAIL, slug: "trail-session-20270116", event_date: "2027-01-16", recurrence: "weekly", series_slug: "trail-session" },
    ]);
    await expect(prepare("update_event", { slug: "trail-session-20270109", changes: { recurrence: "weekly" } })).rejects.toThrow(
      /already a weekly series “trail-session”/,
    );
  });

  it("counts the later weeks from the week's new date", async () => {
    const week = (date: string) => ({ ...TRAIL, id: `w-${date}`, slug: `trail-session-${date.replaceAll("-", "")}`, event_date: date, recurrence: "weekly", series_slug: "trail-session" });
    eventsWorld([week("2027-01-09"), week("2027-01-16"), week("2027-01-23")]);
    const { preview } = await prepare("update_event", {
      slug: "trail-session-20270109",
      changes: { event_date: "2027-01-17", start_time: "08:00" },
    });
    expect(preview).toMatchObject({ following: ["trail-session-20270123"] });
  });

  it("names the later weeks of a weekly run that get the change too", async () => {
    const week = (date: string) => ({ ...TRAIL, id: `w-${date}`, slug: `trail-session-${date.replaceAll("-", "")}`, event_date: date, recurrence: "weekly", series_slug: "trail-session" });
    eventsWorld([week("2027-01-09"), week("2027-01-16"), week("2027-01-23")]);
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
    const week = (date: string, extra: Row = {}) => ({ ...TRAIL, id: `w-${date}`, slug: `trail-session-${date.replaceAll("-", "")}`, event_date: date, recurrence: "weekly", series_slug: "trail-session", ...extra });
    eventsWorld([week("2027-01-02", { is_past: true }), week("2027-01-09"), week("2027-01-16")]);
    const photos = { add_to_gallery: ["/YRC/Events/new.jpg"] };
    const past = await prepare("update_event", { slug: "trail-session-20270102", changes: photos });
    expect(past.preview).toMatchObject({ following: [] });
    const asked = await prepare("update_event", { slug: "trail-session-20270102", changes: photos, apply_to_following_weeks: "true" });
    expect(asked.preview).toMatchObject({ following: ["trail-session-20270109", "trail-session-20270116"] });
    // A new slug is per week: nothing to copy.
    const renamed = await prepare("update_event", { slug: "trail-session-20270109", changes: { slug: "trail-session-x-20270109" } });
    expect(renamed.preview).toMatchObject({ following: [] });

    applyToFollowingWeeks.mockResolvedValue(["trail-session-20270116"]);
    const result = await run("update_event", { slug: "trail-session-20270109", changes: { start_time: "08:00" } });
    expect(applyToFollowingWeeks).toHaveBeenCalledWith("w-2027-01-09", ["start_time"]);
    expect(result).toMatchObject({ alsoUpdatedWeeks: ["trail-session-20270116"] });
    applyToFollowingWeeks.mockClear();
    await run("update_event", { slug: "trail-session-20270109", changes: { start_time: "07:30" }, apply_to_following_weeks: "no" });
    expect(applyToFollowingWeeks).not.toHaveBeenCalled();
  });

  it("refuses cover or gallery paths that aren't on ImageKit, checking only what's new", async () => {
    eventsWorld([]);
    missingMedia.mockResolvedValue(["/YRC/Events/IMG_1.jpg"]);
    await expect(prepare("create_event", NEW_EVENT)).rejects.toThrow(
      "Not found on ImageKit: /YRC/Events/IMG_1.jpg. Use only paths from the attached files or from get_event; never make one up.",
    );
    missingMedia.mockClear();
    missingMedia.mockResolvedValue([]);
    eventsWorld([TRAIL]);
    await prepare("update_event", { slug: TRAIL.slug, changes: { add_to_gallery: ["/YRC/Events/new.jpg"], start_time: "08:00" } });
    expect(missingMedia).toHaveBeenCalledWith(["/YRC/Events/new.jpg"]);
  });

  it("writes only the changed columns", async () => {
    eventsWorld([TRAIL]);
    const result = await run("update_event", {
      slug: TRAIL.slug,
      changes: { start_time: "08:00", city: "Munich", remove_from_gallery: ["/YRC/Events/trail-1.jpg"] },
      apply_to_following_weeks: false,
    });
    const [update] = writes("update");
    expect(Object.keys(update).sort()).toEqual(["gallery", "start_time", "updated_at"]);
    expect(update).toMatchObject({ start_time: "08:00", gallery: [] });
    expect(result).toEqual({ updated: TRAIL.slug, url: `/events/${TRAIL.slug}`, fields: ["start_time", "gallery"] });
  });

  it("adds and removes the route", async () => {
    const path = "routes/00000000-0000-4000-8000-000000000001.gpx";
    loadGpxRoute.mockResolvedValue({ path, line: [[1, 2], [3, 4]], km: 9.8 });
    eventsWorld([TRAIL]);
    const added = await prepare("update_event", { slug: TRAIL.slug, changes: { route_gpx_path: path } });
    // The event has a distance already: the route doesn't overwrite it.
    expect(added.preview).toMatchObject({ changes: [{ field: "route", before: null, after: "new GPX route (9.8 km)" }] });
    await expect(prepare("update_event", { slug: TRAIL.slug, changes: { remove_route: true } })).rejects.toThrow(/Nothing would change/);
    eventsWorld([{ ...TRAIL, route_gpx_path: "routes/old.gpx", route_line: [[1, 2], [3, 4]] }]);
    await run("update_event", { slug: TRAIL.slug, changes: { remove_route: true } });
    expect(writes("update")[0]).toMatchObject({ route_gpx_path: null, route_line: null });
  });
});

describe("get_event, duplicate_event, delete_event", () => {
  it("get_event gives times as HH:MM, links, later weeks and the issues to fix", async () => {
    eventsWorld([{ ...TRAIL, gallery: [{ src: "/YRC/Events/clip.mp4", type: "video" }] }]);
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
    eventsWorld([{ ...TRAIL, end_date: "2027-01-10", recurrence: "weekly", series_slug: "trail-session" }]);
    await expect(
      prepare("duplicate_event", { slug: TRAIL.slug, new_slug: TRAIL.slug, new_event_date: "2027-02-06" }),
    ).rejects.toThrow(/already used/);
    const { summary } = await prepare("duplicate_event", { slug: TRAIL.slug, new_slug: "Trail Camp", new_event_date: "2027-02-06" });
    expect(summary).toBe("Copy “Trail Session” to Sat 6 – Sun 7 Feb 2027 as /events/trail-camp");
    await run("duplicate_event", { slug: TRAIL.slug, new_slug: "trail-camp", new_event_date: "2027-02-06" });
    const [insert] = writes("insert");
    // A copy of a weekly run is a one-off unless asked for.
    expect(insert).toMatchObject({ slug: "trail-camp", event_date: "2027-02-06", end_date: "2027-02-07", is_past: false, recurrence: null });
    for (const key of ["id", "series_slug", "created_at", "updated_at"]) expect(insert).not.toHaveProperty(key);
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
    const week = (date: string, recurrence: string | null = "weekly") => ({ ...TRAIL, id: `w-${date}`, slug: `trail-session-${date.replaceAll("-", "")}`, event_date: date, recurrence, series_slug: "trail-session" });
    eventsWorld([week("2027-01-09"), week("2027-01-16")]);
    await expect(prepare("delete_event", { slug: "trail-session-20270116" })).rejects.toThrow(/newest week of its weekly run/);
    await expect(run("delete_event", { slug: "trail-session-20270116" })).rejects.toThrow(/newest week/);
    await expect(prepare("delete_event", { slug: "trail-session-20270109" })).resolves.toMatchObject({ preview: { kind: "event-delete" } });
    // The run ended (the week before isn't weekly any more): it sticks.
    eventsWorld([week("2027-01-09", null), week("2027-01-16", null)]);
    await expect(run("delete_event", { slug: "trail-session-20270116" })).resolves.toEqual({ deleted: "trail-session-20270116" });
  });

  it("delete_event says how many registrations and check-ins go with it", async () => {
    eventsWorld([TRAIL]);
    const { summary, preview } = await prepare("delete_event", { slug: TRAIL.slug });
    expect(summary).toBe("DELETE “Trail Session” (Sat 9 Jan 2027) with 12 registrations and 1 check-in. Irreversible.");
    expect(preview).toMatchObject({ kind: "event-delete", registrations: 12, checkIns: 1 });
  });
});
