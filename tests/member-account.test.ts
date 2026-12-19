import { describe, expect, it } from "vitest";

import {
  berlinToday,
  buildMemberExport,
  exportFileName,
  holdsAdminSeat,
  stravaProfileFields,
  stravaSessionEmail,
  syntheticStravaEmail,
  upcomingConfirmedEvents,
  type MemberExportInput,
} from "@/lib/member-account";

describe("Strava sign-in email", () => {
  it("creates new members on the placeholder", () => {
    expect(syntheticStravaEmail(4242)).toBe("strava-4242@strava.yasrise.run");
    expect(stravaSessionEmail(4242, null)).toBe("strava-4242@strava.yasrise.run");
  });
  it("signs existing members in on their current email", () => {
    expect(stravaSessionEmail(4242, { email: "strava-4242@strava.yasrise.run" })).toBe(
      "strava-4242@strava.yasrise.run",
    );
    // After verifying a contact email the placeholder is gone — use the real one.
    expect(stravaSessionEmail(4242, { email: "runner@example.com" })).toBe("runner@example.com");
  });
  it("gives up on an existing account without an email (never mints a new account)", () => {
    expect(stravaSessionEmail(4242, { email: null })).toBeNull();
    expect(stravaSessionEmail(4242, { email: "  " })).toBeNull();
    expect(stravaSessionEmail(4242, {})).toBeNull();
  });
});

describe("stravaProfileFields", () => {
  const athlete = {
    firstname: "Sam",
    lastname: "Runner",
    profile: "https://cdn.example/large.jpg",
    profile_medium: "https://cdn.example/medium.jpg",
    city: "Munich",
    country: "Germany",
  };

  it("fills a blank profile from Strava", () => {
    expect(stravaProfileFields(null, athlete)).toEqual({
      first_name: "Sam",
      last_name: "Runner",
      avatar_url: "https://cdn.example/large.jpg",
      city: "Munich",
      country: "Germany",
    });
  });

  it("keeps a name and place the member or an admin set", () => {
    const current = { first_name: "Samira", last_name: "R.", city: "Berlin", country: "DE", avatar_url: null };
    expect(stravaProfileFields(current, athlete)).toMatchObject({
      first_name: "Samira",
      last_name: "R.",
      city: "Berlin",
      country: "DE",
    });
  });

  it("treats empty and whitespace-only values as blank", () => {
    const current = { first_name: "  ", last_name: "", city: "", country: null, avatar_url: "" };
    expect(stravaProfileFields(current, athlete)).toMatchObject({ first_name: "Sam", last_name: "Runner", city: "Munich" });
  });

  it("refreshes the photo from Strava at login, keeps it when linking", () => {
    const current = { avatar_url: "https://cdn.example/old.jpg" };
    expect(stravaProfileFields(current, athlete).avatar_url).toBe("https://cdn.example/large.jpg");
    expect(stravaProfileFields(current, athlete, { keepPhoto: true }).avatar_url).toBe("https://cdn.example/old.jpg");
    expect(stravaProfileFields(current, { ...athlete, profile: null, profile_medium: null }).avatar_url).toBe(
      "https://cdn.example/old.jpg",
    );
  });

  it("falls back to empty names, as before", () => {
    expect(stravaProfileFields(null, {})).toEqual({
      first_name: "",
      last_name: "",
      avatar_url: null,
      city: null,
      country: null,
    });
  });
});

describe("holdsAdminSeat", () => {
  const seats = [
    { email: "Coach@Example.com", strava_athlete_id: null },
    { email: "label-only", strava_athlete_id: 77 },
  ];
  it("matches the linked athlete or the seat email (case-insensitive)", () => {
    expect(holdsAdminSeat(seats, { athleteId: 77, email: "strava-77@strava.yasrise.run" })).toBe(true);
    expect(holdsAdminSeat(seats, { athleteId: null, email: "coach@example.COM" })).toBe(true);
  });
  it("does not match other members", () => {
    expect(holdsAdminSeat(seats, { athleteId: 78, email: "runner@example.com" })).toBe(false);
    expect(holdsAdminSeat(seats, { athleteId: undefined, email: null })).toBe(false);
    expect(holdsAdminSeat([], { athleteId: 77, email: "coach@example.com" })).toBe(false);
  });
});

describe("upcomingConfirmedEvents", () => {
  const event = (id: string, event_date: string, extra: Partial<{ is_past: boolean; end_date: string | null }> = {}) => ({
    id,
    slug: `slug-${id}`,
    is_past: false,
    event_date,
    end_date: null,
    ...extra,
  });

  it("keeps confirmed spots on events that aren't over (Berlin day)", () => {
    const rows = [
      { status: "confirmed", events: event("today", "2026-12-03") },
      { status: null, events: [event("legacy", "2026-12-10")] }, // pre-0014 rows are confirmed
      { status: "waitlisted", events: event("waiting", "2026-12-10") },
      { status: "confirmed", events: event("over", "2026-12-02") },
      { status: "confirmed", events: event("flagged", "2026-12-10", { is_past: true }) },
      { status: "confirmed", events: event("multi", "2026-12-01", { end_date: "2026-12-03" }) },
      { status: "confirmed", events: null },
    ];
    expect(upcomingConfirmedEvents(rows, "2026-12-03")).toEqual([
      { id: "today", slug: "slug-today" },
      { id: "legacy", slug: "slug-legacy" },
      { id: "multi", slug: "slug-multi" },
    ]);
  });

  it("reports each event once", () => {
    const e = event("a", "2026-12-10");
    expect(upcomingConfirmedEvents([{ events: e }, { events: e }], "2026-12-03")).toHaveLength(1);
  });
});

describe("dates", () => {
  it("uses the Berlin calendar day", () => {
    // 23:30 UTC on 3 Dec is already 4 Dec in Berlin.
    expect(berlinToday(new Date("2026-12-03T23:30:00Z"))).toBe("2026-12-04");
    expect(exportFileName(new Date("2026-12-03T10:00:00Z"))).toBe("yas-rise-data-2026-12-03.json");
  });
});

describe("buildMemberExport", () => {
  const input: MemberExportInput = {
    user: {
      id: "user-1",
      email: "runner@example.com",
      created_at: "2026-01-01T00:00:00Z",
      last_sign_in_at: "2026-12-01T08:00:00Z",
    },
    profile: {
      first_name: "Ana",
      last_name: "Lee",
      city: "Munich",
      country: null,
      avatar_url: "https://example.com/a.jpg",
      strava_athlete_id: 77,
      leaderboard_opt_out: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-06-01T00:00:00Z",
    },
    registrations: [
      {
        status: "waitlisted",
        created_at: "2026-12-02T10:00:00Z",
        events: { title: "Night Run", slug: "night-run", event_date: "2026-12-12" },
      },
      {
        created_at: "2026-11-01T10:00:00Z",
        promoted_at: "2026-11-02T10:00:00Z",
        events: [{ title: "Long Run", slug: "long-run", event_date: "2026-11-08" }],
      },
    ],
    attendance: [
      {
        checked_in_at: "2026-11-08T07:00:00Z",
        checked_in_by: "admin-uuid",
        events: { title: "Long Run", slug: "long-run", event_date: "2026-11-08" },
      },
      { checked_in_at: "2026-10-01T07:00:00Z", events: null },
    ],
    scores: [
      {
        action_key: "event_attendance",
        points: 10,
        created_at: "2026-11-08T07:00:00Z",
        events: { title: "Long Run", slug: "long-run", event_date: "2026-11-08" },
        score_actions: { description: "Checked in at an event" },
      },
      {
        action_key: "admin_adjustment",
        points: -3,
        note: "Duplicate check-in",
        created_at: "2026-11-09T07:00:00Z",
        score_actions: [{ description: "Manual adjustment" }],
      },
    ],
    newsletter: { email: "runner@example.com", source: "website", created_at: "2026-02-01T00:00:00Z" },
  };

  it("shapes every section with whitelisted fields", () => {
    const data = buildMemberExport(input, new Date("2026-12-03T10:00:00Z"));
    expect(data.exported_at).toBe("2026-12-03T10:00:00.000Z");
    expect(data.account).toEqual({
      id: "user-1",
      email: "runner@example.com",
      created_at: "2026-01-01T00:00:00Z",
      last_sign_in_at: "2026-12-01T08:00:00Z",
      strava_athlete_id: 77,
    });
    expect(data.profile).toMatchObject({ first_name: "Ana", shown_on_leaderboard: false, country: null });
    // Chronological, legacy rows count as confirmed, joins unwrapped.
    expect(data.event_registrations).toEqual([
      {
        event: { title: "Long Run", slug: "long-run", date: "2026-11-08" },
        status: "confirmed",
        registered_at: "2026-11-01T10:00:00Z",
        confirmed_from_waitlist_at: "2026-11-02T10:00:00Z",
        from_a_strava_join: false,
      },
      {
        event: { title: "Night Run", slug: "night-run", date: "2026-12-12" },
        status: "waitlisted",
        registered_at: "2026-12-02T10:00:00Z",
        confirmed_from_waitlist_at: null,
        from_a_strava_join: false,
      },
    ]);
    expect(data.event_check_ins.map((c) => c.method)).toEqual(["QR code", "checked in by an organiser"]);
    expect(data.strava_join_sync).toEqual({ on: false });
    const synced = buildMemberExport({
      ...input,
      stravaJoinSync: { enabled_at: "2026-12-19T10:00:00Z", checked_at: "2026-12-19T10:05:00Z" },
      stravaJoinsSeen: [{ seen_at: "2026-12-19T10:05:00Z", events: { title: "Loop", slug: "loop", event_date: "2026-12-22" } }],
    });
    expect(synced.strava_join_sync).toEqual({
      on: true,
      since: "2026-12-19T10:00:00Z",
      last_checked: "2026-12-19T10:05:00Z",
      joins_seen: [{ event: { title: "Loop", slug: "loop", date: "2026-12-22" }, seen_at: "2026-12-19T10:05:00Z" }],
    });
    expect(data.event_check_ins[0].event).toBeNull();
    expect(data.points.total).toBe(7);
    expect(data.points.entries[1]).toEqual({
      date: "2026-11-09T07:00:00Z",
      points: -3,
      action: "admin_adjustment",
      description: "Manual adjustment",
      note: "Duplicate check-in",
      event: null,
    });
    expect(data.newsletter).toEqual({
      subscribed: true,
      email: "runner@example.com",
      since: "2026-02-01T00:00:00Z",
      source: "website",
    });
  });

  it("never exposes admin ids, tokens or the Strava placeholder", () => {
    const data = buildMemberExport({
      ...input,
      user: { ...input.user, email: "strava-77@strava.yasrise.run" },
      newsletter: null,
    });
    const json = JSON.stringify(data);
    expect(json).not.toContain("admin-uuid");
    expect(json).not.toContain("strava.yasrise.run");
    expect(json).not.toMatch(/access_token|refresh_token/);
    expect(data.account.email).toBeNull();
    expect(data.newsletter).toEqual({ subscribed: false });
  });

  it("copes with an empty account", () => {
    const data = buildMemberExport({
      user: { id: "u" },
      profile: null,
      registrations: [],
      attendance: [],
      scores: [],
      newsletter: null,
    });
    expect(data.profile).toBeNull();
    expect(data.points).toEqual({ total: 0, entries: [] });
    expect(data.account.strava_athlete_id).toBeNull();
  });
});
