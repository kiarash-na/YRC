import { describe, expect, it } from "vitest";

import { toCsv } from "@/lib/csv";
import {
  berlinToday,
  bookingStatusLabel,
  buildMemberBookings,
  canRemoveBooking,
  formatBerlinDate,
  formatEventDay,
  isBlocked,
  isEventOver,
  MEMBER_CSV_HEADER,
  memberCsvRow,
  membersHref,
  memberSearchWords,
  parseMembersQuery,
  selectMembers,
  type BookingEvent,
  type MemberRow,
} from "@/lib/members";

describe("parseMembersQuery", () => {
  it("uses defaults for missing or unknown values", () => {
    expect(parseMembersQuery({})).toEqual({ q: "", filter: "all", sort: "newest", page: 1 });
    expect(parseMembersQuery({ filter: "nope", sort: "random", page: "abc" })).toEqual({
      q: "",
      filter: "all",
      sort: "newest",
      page: 1,
    });
    expect(parseMembersQuery({ page: "-3" }).page).toBe(1);
    expect(parseMembersQuery({ page: "0" }).page).toBe(1);
  });

  it("reads known values, from a record or URLSearchParams", () => {
    expect(parseMembersQuery({ q: "  Ana ", filter: "blocked", sort: "points", page: "3" })).toEqual({
      q: "Ana",
      filter: "blocked",
      sort: "points",
      page: 3,
    });
    expect(
      parseMembersQuery(new URLSearchParams("q=lee&filter=no-strava&sort=last-check-in&page=2")),
    ).toEqual({ q: "lee", filter: "no-strava", sort: "last-check-in", page: 2 });
  });

  it("takes the first of repeated params, caps the search and the page", () => {
    expect(parseMembersQuery({ q: ["a", "b"], filter: ["admins", "hidden"] })).toMatchObject({
      q: "a",
      filter: "admins",
    });
    expect(parseMembersQuery({ q: "x".repeat(100) }).q).toHaveLength(60);
    expect(parseMembersQuery({ page: "999999999" }).page).toBe(10_000);
  });
});

describe("membersHref", () => {
  const base = { q: "", filter: "all", sort: "newest", page: 1 } as const;

  it("leaves defaults out", () => {
    expect(membersHref(base)).toBe("/admin/members");
    expect(membersHref({ ...base, q: "ana lee", filter: "email", sort: "name", page: 2 })).toBe(
      "/admin/members?q=ana+lee&filter=email&sort=name&page=2",
    );
  });

  it("applies a patch and an other path (CSV)", () => {
    const query = { ...base, q: "x", page: 4 };
    expect(membersHref(query, { filter: "strava", page: 1 })).toBe("/admin/members?q=x&filter=strava");
    expect(membersHref(query, { page: 1 }, "/admin/members/members.csv")).toBe("/admin/members/members.csv?q=x");
  });
});

describe("member search", () => {
  it("strips PostgREST filter syntax and splits into words", () => {
    expect(memberSearchWords("Ana Lee")).toEqual(["Ana", "Lee"]);
    expect(memberSearchWords("a,b),last.eq.x")).toEqual(["a", "b", "last", "eq"]);
    expect(memberSearchWords('*%"\'\\:()[]{}')).toEqual([]);
    expect(memberSearchWords("anna@example.com")).toEqual(["anna@example", "com"]);
    expect(memberSearchWords("one two three four five")).toHaveLength(4);
  });
});

describe("search, filters and sort", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  const make = (id: string, more: Partial<MemberRow> = {}): MemberRow => ({
    id,
    first_name: id,
    last_name: null,
    avatar_url: null,
    city: null,
    country: null,
    created_at: "2026-11-01T10:00:00.000000Z",
    leaderboard_opt_out: false,
    strava_athlete_id: null,
    email: null,
    last_sign_in_at: null,
    banned_until: null,
    is_admin: false,
    total_points: 0,
    registrations: 0,
    check_ins: 0,
    last_check_in_at: null,
    ...more,
  });
  const ids = (rows: MemberRow[], query: Partial<Parameters<typeof selectMembers>[1]>) =>
    selectMembers(rows, { q: "", filter: "all", sort: "name", ...query }, now).map((r) => r.id);

  it("wants every word in the name, email or city, in any case and script", () => {
    const rows = [
      make("a", { first_name: "Özlem", last_name: "Ärger", city: "Berlin" }),
      make("b", { first_name: "Анна", email: "anna@example.test" }),
    ];
    expect(ids(rows, { q: "özlem BERLIN" })).toEqual(["a"]);
    expect(ids(rows, { q: "анна" })).toEqual(["b"]);
    expect(ids(rows, { q: "anna berlin" })).toEqual([]);
    expect(ids(rows, { q: "x),id.eq.1" })).toEqual([]);
  });

  it("knows each filter", () => {
    const rows = [
      make("email", { email: "a@example.test" }),
      make("strava", { strava_athlete_id: 1 }),
      make("blocked", { banned_until: "2026-12-04T00:00:00.000000Z" }),
      make("free-again", { banned_until: "2026-12-01T00:00:00.000000Z" }),
      make("admins", { is_admin: true }),
      make("hidden", { leaderboard_opt_out: true }),
    ];
    for (const filter of ["email", "strava", "blocked", "admins", "hidden"] as const) expect(ids(rows, { filter })).toEqual([filter]);
    expect(ids(rows, { filter: "no-strava" })).not.toContain("strava");
    expect(ids(rows, { filter: "all" })).toHaveLength(6);
  });

  it("sorts names like an alphabet, numbers and days from the top, ties by newest and id", () => {
    const rows = [
      make("1", { first_name: "Zoe", total_points: 5 }),
      make("2", { first_name: "Özlem", total_points: 9, last_check_in_at: "2026-11-02T00:00:00.000000Z" }),
      make("3", { first_name: "Otto", total_points: 5, created_at: "2026-11-09T10:00:00.000000Z" }),
    ];
    expect(ids(rows, { sort: "name" })).toEqual(["3", "2", "1"]);
    expect(ids(rows, { sort: "points" })).toEqual(["2", "3", "1"]);
    expect(ids(rows, { sort: "newest" })).toEqual(["3", "1", "2"]);
    expect(ids(rows, { sort: "last-check-in" })).toEqual(["2", "3", "1"]);
  });
});

describe("isBlocked", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  it("is true only while the ban runs", () => {
    expect(isBlocked(null, now)).toBe(false);
    expect(isBlocked("2126-11-09T12:00:00Z", now)).toBe(true);
    expect(isBlocked("2026-12-01T00:00:00Z", now)).toBe(false);
    expect(isBlocked("not a date", now)).toBe(false);
  });
});

describe("member CSV", () => {
  const row: MemberRow = {
    id: "11111111-1111-4111-8111-111111111111",
    first_name: "=Ana",
    last_name: "Lee",
    avatar_url: null,
    city: "Berlin",
    country: null,
    created_at: "2026-11-01T10:00:00+00:00",
    leaderboard_opt_out: true,
    strava_athlete_id: 42,
    email: null,
    last_sign_in_at: null,
    banned_until: "2126-01-01T00:00:00+00:00",
    is_admin: false,
    total_points: 15,
    registrations: 3,
    check_ins: 2,
    last_check_in_at: "2026-11-20T08:00:00+00:00",
  };

  it("has one cell per header column, flags as yes/no", () => {
    const cells = memberCsvRow(row, new Date("2026-12-03T12:00:00Z"));
    expect(cells).toHaveLength(MEMBER_CSV_HEADER.length);
    expect(cells.slice(-3)).toEqual(["no", "yes", "yes"]);
    expect(cells[3]).toBe("");
    expect(cells[7]).toBe(15);
  });

  it("is formula-safe through toCsv", () => {
    const csv = toCsv(MEMBER_CSV_HEADER, [memberCsvRow(row)]);
    expect(csv).toContain(`"'=Ana"`);
  });
});

describe("dates", () => {
  it("uses the Berlin calendar day", () => {
    // 23:30 UTC on 2 Dec is already 3 Dec in Berlin (CET, UTC+1).
    expect(berlinToday(new Date("2026-12-02T23:30:00Z"))).toBe("2026-12-03");
    expect(formatBerlinDate("2026-12-02T23:30:00Z")).toBe("3 Dec 2026");
    expect(formatEventDay("2026-12-06")).toBe("Sun, 6 Dec 2026");
  });

  it("treats an event as over after its last day (or when flagged past)", () => {
    const event = { event_date: "2026-12-03", end_date: null, is_past: false };
    expect(isEventOver(event, "2026-12-03")).toBe(false);
    expect(isEventOver(event, "2026-12-04")).toBe(true);
    expect(isEventOver({ ...event, end_date: "2026-12-05" }, "2026-12-04")).toBe(false);
    expect(isEventOver({ ...event, is_past: true }, "2026-12-01")).toBe(true);
  });
});

describe("buildMemberBookings", () => {
  const today = "2026-12-03";
  const event = (id: string, date: string): BookingEvent => ({
    id,
    title: `Event ${id}`,
    slug: `event-${id}`,
    event_date: date,
    end_date: null,
    is_past: date < today,
  });
  const upcomingConfirmed = event("a", "2026-12-10");
  const upcomingWaitlisted = event("b", "2026-12-06");
  const pastCheckedIn = event("c", "2026-11-20");
  const pastNoShow = event("d", "2026-11-27");
  const pastWalkIn = event("e", "2026-11-01");
  const pastMissed = event("f", "2026-11-15");
  const todayCheckedIn = event("g", "2026-12-03");

  const { upcoming, past } = buildMemberBookings(
    [
      { event_id: "a", created_at: "2026-12-01T10:00:00Z", status: "confirmed", added_by: "admin-1", events: upcomingConfirmed },
      { event_id: "b", created_at: "2026-12-01T11:00:00Z", status: "waitlisted", waitlist_position: 2, events: [upcomingWaitlisted] },
      { event_id: "c", created_at: "2026-11-10T10:00:00Z", status: null, events: pastCheckedIn },
      { event_id: "d", created_at: "2026-11-11T10:00:00Z", status: "confirmed", events: pastNoShow },
      { event_id: "f", created_at: "2026-11-12T10:00:00Z", status: "waitlisted", events: pastMissed },
      { event_id: "g", created_at: "2026-12-02T10:00:00Z", status: "confirmed", events: todayCheckedIn },
      { event_id: "gone", created_at: "2026-11-12T10:00:00Z", status: "confirmed", events: null },
    ],
    [
      { event_id: "c", checked_in_at: "2026-11-20T09:00:00Z", events: pastCheckedIn },
      { event_id: "e", checked_in_at: "2026-11-01T09:00:00Z", checked_in_by: "admin-2", events: pastWalkIn },
      { event_id: "g", checked_in_at: "2026-12-03T07:00:00Z", events: todayCheckedIn },
    ],
    today,
  );

  it("splits upcoming (soonest first) from past (latest first)", () => {
    expect(upcoming.map((b) => b.event.id)).toEqual(["g", "b", "a"]);
    expect(past.map((b) => b.event.id)).toEqual(["d", "c", "f", "e"]);
  });

  it("derives each status", () => {
    const status = Object.fromEntries([...upcoming, ...past].map((b) => [b.event.id, b.status]));
    expect(status).toEqual({
      a: "confirmed",
      b: "waitlisted",
      c: "checked_in",
      d: "no_show",
      e: "walk_in",
      f: "missed",
      g: "checked_in",
    });
  });

  it("carries the waitlist position and who made the change", () => {
    const b = upcoming.find((x) => x.event.id === "b")!;
    expect(b.waitlistPosition).toBe(2);
    expect(bookingStatusLabel(b)).toBe("Waitlist #2");
    expect(upcoming.find((x) => x.event.id === "a")!.addedByAdmin).toBe(true);
    expect(past.find((x) => x.event.id === "e")!.checkedInByAdmin).toBe(true);
  });

  it("only lets upcoming, not-yet-checked-in bookings be removed", () => {
    const removable = [...upcoming, ...past].filter(canRemoveBooking).map((b) => b.event.id);
    expect(removable).toEqual(["b", "a"]);
  });

  it("labels every status", () => {
    expect(bookingStatusLabel({ status: "confirmed", waitlistPosition: null })).toBe("Confirmed");
    expect(bookingStatusLabel({ status: "waitlisted", waitlistPosition: null })).toBe("Waitlist");
    expect(bookingStatusLabel({ status: "checked_in", waitlistPosition: null })).toBe("Checked in");
    expect(bookingStatusLabel({ status: "walk_in", waitlistPosition: null })).toBe("Walk-in");
    expect(bookingStatusLabel({ status: "no_show", waitlistPosition: null })).toBe("No-show");
    expect(bookingStatusLabel({ status: "missed", waitlistPosition: null })).toBe("Waitlist, no spot");
  });
});

