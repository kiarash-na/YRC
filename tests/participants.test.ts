import { describe, expect, it } from "vitest";

import { toCsv } from "@/lib/csv";
import {
  addDays,
  berlinToday,
  buildParticipants,
  canCheckInOn,
  countParticipants,
  describeEventCounts,
  displayName,
  fillRatio,
  filterCounts,
  filterLabel,
  filterParticipants,
  foldText,
  formatBerlinDateTime,
  formatBerlinStamp,
  initialsOf,
  isEventOver,
  participantActions,
  participantCsvRows,
  PARTICIPANT_CSV_HEADER,
  realEmail,
  type AttendanceInput,
  type RegistrationInput,
} from "@/lib/participants";

const profile = (id: string, first = "", last = "") => ({
  id,
  first_name: first,
  last_name: last,
  avatar_url: null,
});

describe("realEmail", () => {
  it("hides Strava placeholder addresses", () => {
    expect(realEmail("strava-123@strava.yasrise.run")).toBeNull();
    expect(realEmail("STRAVA-9@Strava.YasRise.run")).toBeNull();
  });
  it("keeps real addresses and handles missing ones", () => {
    expect(realEmail("runner@example.com")).toBe("runner@example.com");
    expect(realEmail(null)).toBeNull();
    expect(realEmail(undefined)).toBeNull();
    expect(realEmail("")).toBeNull();
  });
});

describe("names", () => {
  it("joins first and last name, with a fallback", () => {
    expect(displayName({ first_name: "Ana", last_name: "Lee" })).toBe("Ana Lee");
    expect(displayName({ first_name: "Ana", last_name: "" })).toBe("Ana");
    expect(displayName({ first_name: "", last_name: "" })).toBe("Unnamed member");
    expect(displayName(null)).toBe("Unnamed member");
  });
  it("builds initials", () => {
    expect(initialsOf({ first_name: "ana", last_name: "lee" })).toBe("AL");
    expect(initialsOf({ first_name: "", last_name: null })).toBe("YRC");
  });
});

describe("buildParticipants", () => {
  const registrations: RegistrationInput[] = [
    { profile_id: "b", created_at: "2026-12-02T10:00:00Z", profiles: profile("b", "Bo", "Ng") },
    { profile_id: "a", created_at: "2026-12-01T09:00:00Z", profiles: [profile("a", "Ana", "Lee")] },
  ];
  const attendance: AttendanceInput[] = [
    { profile_id: "a", checked_in_at: "2026-12-05T06:31:00Z", profiles: profile("a", "Ana", "Lee") },
    { profile_id: "w", checked_in_at: "2026-12-05T06:40:00Z", profiles: profile("w", "Wal", "K") },
  ];
  const emails = new Map([
    ["a", "ana@example.com"],
    ["b", "strava-1@strava.yasrise.run"],
  ]);

  it("merges registrations and check-ins into one row per member", () => {
    const rows = buildParticipants(registrations, attendance, emails);
    expect(rows.map((r) => [r.profileId, r.status])).toEqual([
      ["a", "checked_in"],
      ["b", "registered"],
      ["w", "walk_in"],
    ]);
  });

  it("orders registered members by sign-up time, walk-ins last", () => {
    const rows = buildParticipants(registrations, attendance);
    expect(rows[0].registeredAt).toBe("2026-12-01T09:00:00Z");
    expect(rows[2].registeredAt).toBeNull();
  });

  it("resolves names, to-one joins returned as arrays, and emails", () => {
    const [a, b, w] = buildParticipants(registrations, attendance, emails);
    expect(a.name).toBe("Ana Lee");
    expect(a.email).toBe("ana@example.com");
    expect(a.checkedInAt).toBe("2026-12-05T06:31:00Z");
    expect(b.email).toBeNull(); // Strava placeholder hidden
    expect(w.email).toBeNull(); // unknown
    expect(w.initials).toBe("WK");
  });

  it("survives a deleted profile join", () => {
    const rows = buildParticipants(
      [{ profile_id: "x", created_at: "2026-12-01T00:00:00Z", profiles: null }],
      [],
    );
    expect(rows[0].name).toBe("Unnamed member");
  });

  it("is empty when nobody signed up", () => {
    expect(buildParticipants([], [])).toEqual([]);
  });
});

describe("countParticipants", () => {
  it("counts registered, checked in, walk-ins and no-shows", () => {
    const rows = buildParticipants(
      [
        { profile_id: "a", created_at: "2026-12-01T00:00:00Z", profiles: null },
        { profile_id: "b", created_at: "2026-12-01T00:00:00Z", profiles: null },
      ],
      [
        { profile_id: "a", checked_in_at: "2026-12-05T06:00:00Z", profiles: null },
        { profile_id: "c", checked_in_at: "2026-12-05T06:00:00Z", profiles: null },
      ],
    );
    expect(countParticipants(rows)).toEqual({
      registered: 2,
      waitlisted: 0,
      checkedIn: 2,
      walkIns: 1,
      noShows: 1,
    });
  });
});

describe("waitlist", () => {
  const rows = buildParticipants(
    [
      { profile_id: "w2", created_at: "2026-12-01T10:00:02Z", status: "waitlisted", profiles: null },
      { profile_id: "c1", created_at: "2026-12-01T10:00:05Z", status: "confirmed", added_by: "admin", profiles: null },
      { profile_id: "w1", created_at: "2026-12-01T10:00:01Z", status: "waitlisted", profiles: null },
      { profile_id: "c0", created_at: "2026-12-01T10:00:00Z", profiles: null },
    ],
    [{ profile_id: "w2", checked_in_at: "2026-12-05T06:00:00Z", checked_in_by: "admin", profiles: null }],
  );

  it("lists confirmed first, then the waitlist in order, with positions", () => {
    expect(rows.map((r) => [r.profileId, r.status, r.waitlistPosition])).toEqual([
      ["c0", "registered", null],
      ["c1", "registered", null],
      ["w1", "waitlisted", 1],
      ["w2", "checked_in", 2],
    ]);
  });

  it("treats rows without a status (pre-0014) as confirmed", () => {
    expect(rows[0].registrationStatus).toBe("confirmed");
  });

  it("flags admin-added registrations and manual check-ins", () => {
    expect(rows.find((r) => r.profileId === "c1")?.addedByAdmin).toBe(true);
    expect(rows.find((r) => r.profileId === "c0")?.addedByAdmin).toBe(false);
    expect(rows.find((r) => r.profileId === "w2")?.checkedInByAdmin).toBe(true);
  });

  it("counts the waitlist separately and a waitlisted no-show is not a no-show", () => {
    expect(countParticipants(rows)).toEqual({
      registered: 2,
      waitlisted: 2,
      checkedIn: 1,
      walkIns: 0,
      noShows: 2,
    });
  });
});

describe("formatBerlinDateTime", () => {
  it("formats in Berlin time (CET in winter)", () => {
    expect(formatBerlinDateTime("2026-12-03T17:42:00Z")).toBe("3 Dec, 18:42");
  });
  it("handles summer time (CEST)", () => {
    expect(formatBerlinDateTime("2026-07-01T05:30:00Z")).toBe("1 Jul, 07:30");
  });
});

describe("event day (Berlin)", () => {
  it("takes today's date in Berlin, not UTC", () => {
    // 23:30 UTC on 4 Dec is already 5 Dec in Berlin (CET, +1).
    expect(berlinToday(new Date("2026-12-04T23:30:00Z"))).toBe("2026-12-05");
    expect(berlinToday(new Date("2026-12-04T22:59:00Z"))).toBe("2026-12-04");
    // CEST (+2) in summer.
    expect(berlinToday(new Date("2026-07-01T22:30:00Z"))).toBe("2026-07-02");
  });

  it("adds calendar days across month and year ends", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29"); // DST weekend
    expect(addDays("2026-12-05", 0)).toBe("2026-12-05");
  });

  it("is over after the last day or once flagged past", () => {
    const oneDay = { event_date: "2026-12-05", end_date: null, is_past: false };
    expect(isEventOver(oneDay, "2026-12-05")).toBe(false);
    expect(isEventOver(oneDay, "2026-12-06")).toBe(true);
    const camp = { event_date: "2026-12-05", end_date: "2026-12-07", is_past: false };
    expect(isEventOver(camp, "2026-12-07")).toBe(false);
    expect(isEventOver(camp, "2026-12-08")).toBe(true);
    expect(isEventOver({ ...oneDay, is_past: true }, "2026-12-01")).toBe(true);
  });

  it("opens manual check-in on the first day and keeps it open", () => {
    expect(canCheckInOn({ event_date: "2026-12-05" }, "2026-12-04")).toBe(false);
    expect(canCheckInOn({ event_date: "2026-12-05" }, "2026-12-05")).toBe(true);
    expect(canCheckInOn({ event_date: "2026-12-05" }, "2027-01-10")).toBe(true);
  });
});

describe("filters and search", () => {
  const rows = buildParticipants(
    [
      { profile_id: "c1", created_at: "2026-12-01T10:00:00Z", status: "confirmed", profiles: profile("c1", "José", "Álvarez") },
      { profile_id: "c2", created_at: "2026-12-01T10:00:01Z", status: "confirmed", profiles: profile("c2", "Ana", "Lee") },
      { profile_id: "w1", created_at: "2026-12-01T10:00:02Z", status: "waitlisted", profiles: profile("w1", "Bo", "Ng") },
    ],
    [
      { profile_id: "c2", checked_in_at: "2026-12-05T06:00:00Z", profiles: null },
      { profile_id: "x", checked_in_at: "2026-12-05T06:05:00Z", profiles: profile("x", "Wal", "Kim") },
    ],
    new Map([["c2", "ana@example.com"]]),
  );

  it("counts every chip", () => {
    expect(filterCounts(rows)).toEqual({
      all: 4,
      confirmed: 2,
      waitlisted: 1,
      checked_in: 2,
      not_checked_in: 1,
      walk_in: 1,
    });
  });

  it("filters by chip", () => {
    const ids = (f: Parameters<typeof filterParticipants>[1]) => filterParticipants(rows, f).map((r) => r.profileId);
    expect(ids("confirmed")).toEqual(["c1", "c2"]);
    expect(ids("waitlisted")).toEqual(["w1"]);
    expect(ids("checked_in")).toEqual(["c2", "x"]);
    expect(ids("not_checked_in")).toEqual(["c1"]);
    expect(ids("walk_in")).toEqual(["x"]);
  });

  it("searches name and email, ignoring case and accents, every word must match", () => {
    expect(filterParticipants(rows, "all", "jose").map((r) => r.profileId)).toEqual(["c1"]);
    expect(filterParticipants(rows, "all", "ALVAREZ jo").map((r) => r.profileId)).toEqual(["c1"]);
    expect(filterParticipants(rows, "all", "example.com").map((r) => r.profileId)).toEqual(["c2"]);
    expect(filterParticipants(rows, "all", "  ").length).toBe(4);
    expect(filterParticipants(rows, "walk_in", "ana")).toEqual([]);
  });

  it("folds text", () => {
    expect(foldText("  Zoë Müller ")).toBe("zoe muller");
  });

  it("calls not-checked-in no-shows once the event is over", () => {
    expect(filterLabel("not_checked_in", false)).toBe("Not checked in");
    expect(filterLabel("not_checked_in", true)).toBe("No-shows");
    expect(filterLabel("waitlisted", true)).toBe("Waitlist");
  });
});

describe("participantActions", () => {
  const [confirmed, checkedIn, waitlisted, walkIn] = buildParticipants(
    [
      { profile_id: "c", created_at: "2026-12-01T10:00:00Z", status: "confirmed", profiles: null },
      { profile_id: "k", created_at: "2026-12-01T10:00:01Z", status: "confirmed", profiles: null },
      { profile_id: "w", created_at: "2026-12-01T10:00:02Z", status: "waitlisted", profiles: null },
    ],
    [
      { profile_id: "k", checked_in_at: "2026-12-05T06:00:00Z", profiles: null },
      { profile_id: "x", checked_in_at: "2026-12-05T06:05:00Z", profiles: null },
    ],
  );

  it("before the event day: waitlist moves and remove, no check-in", () => {
    const opts = { canCheckIn: false, isOver: false };
    expect(participantActions(confirmed, opts)).toEqual({
      checkIn: false,
      undoCheckIn: false,
      confirm: false,
      waitlist: true,
      remove: true,
    });
    expect(participantActions(waitlisted, opts)).toMatchObject({ confirm: true, waitlist: false });
  });

  it("offers no waitlist move on an event without a capacity", () => {
    const opts = { canCheckIn: false, isOver: false, hasCapacity: false };
    expect(participantActions(confirmed, opts)).toMatchObject({ waitlist: false, remove: true });
    expect(participantActions(waitlisted, opts)).toMatchObject({ confirm: true });
  });

  it("on the event day: check in, undo", () => {
    const opts = { canCheckIn: true, isOver: false };
    expect(participantActions(confirmed, opts).checkIn).toBe(true);
    expect(participantActions(checkedIn, opts)).toMatchObject({ checkIn: false, undoCheckIn: true });
    expect(participantActions(walkIn, opts)).toEqual({
      checkIn: false,
      undoCheckIn: true,
      confirm: false,
      waitlist: false,
      remove: false,
    });
  });

  it("after the event: no waitlist moves, check-in and remove still possible", () => {
    const opts = { canCheckIn: true, isOver: true };
    expect(participantActions(confirmed, opts)).toMatchObject({ checkIn: true, waitlist: false, remove: true });
    expect(participantActions(waitlisted, opts)).toMatchObject({ confirm: false });
  });
});

describe("event counts", () => {
  it("describes counts with and without a capacity", () => {
    expect(describeEventCounts({ capacity: 20, registered: 12, waitlisted: 3, checked_in: 5 })).toBe(
      "12 / 20 confirmed · 3 waitlist · 5 checked in",
    );
    expect(describeEventCounts({ capacity: null, registered: 12, waitlisted: 0, checked_in: 0 })).toBe(
      "12 confirmed",
    );
    expect(describeEventCounts({ capacity: null, registered: 0, waitlisted: 0, checked_in: 4 })).toBe(
      "0 confirmed · 4 checked in",
    );
  });

  it("computes the fill ratio, clamped, null when unlimited", () => {
    expect(fillRatio({ capacity: 20, registered: 5 })).toBe(0.25);
    expect(fillRatio({ capacity: 10, registered: 12 })).toBe(1);
    expect(fillRatio({ capacity: null, registered: 12 })).toBeNull();
  });
});

describe("participant CSV", () => {
  const rows = buildParticipants(
    [
      { profile_id: "c", created_at: "2026-12-01T09:05:00Z", status: "confirmed", added_by: "admin", profiles: profile("c", "Ana", "Lee") },
      { profile_id: "w", created_at: "2026-12-01T10:00:00Z", status: "waitlisted", via_strava: true, profiles: profile("w", "=cmd", "") },
    ],
    [
      { profile_id: "c", checked_in_at: "2026-07-05T05:30:00Z", checked_in_by: "admin", profiles: null },
      { profile_id: "x", checked_in_at: "2026-12-05T06:05:00Z", profiles: profile("x", "Wal", "") },
    ],
    new Map([
      ["c", "ana@example.com"],
      ["w", "strava-1@strava.yasrise.run"],
    ]),
  );

  it("formats Berlin timestamps that sort as text", () => {
    expect(formatBerlinStamp("2026-12-03T17:42:00Z")).toBe("2026-12-03 18:42");
    expect(formatBerlinStamp("2026-07-01T22:05:00Z")).toBe("2026-07-02 00:05");
  });

  it("has one row per participant with real emails only", () => {
    expect(PARTICIPANT_CSV_HEADER).toHaveLength(9);
    expect(participantCsvRows(rows)).toEqual([
      ["Ana Lee", "ana@example.com", "Confirmed", null, "2026-12-01 10:05", "2026-07-05 07:30", "yes", "yes", "no"],
      ["=cmd", null, "Waitlist", 1, "2026-12-01 11:00", null, "no", null, "yes"],
      ["Wal", null, "Walk-in", null, null, "2026-12-05 07:05", null, "no", null],
    ]);
  });

  it("goes through toCsv with formula escaping", () => {
    const csv = toCsv(PARTICIPANT_CSV_HEADER, participantCsvRows(rows));
    expect(csv).toContain('"\'=cmd"');
    expect(csv).not.toContain("strava.yasrise.run");
  });
});
