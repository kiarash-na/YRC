import { describe, expect, it } from "vitest";

import {
  buildParticipants,
  countParticipants,
  displayName,
  formatBerlinDateTime,
  initialsOf,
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
