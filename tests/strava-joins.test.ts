import { describe, expect, it } from "vitest";

import {
  describeSweep,
  formatRateUsage,
  hasRoom,
  isStravaLinkWithoutEvent,
  joinNotice,
  occurrenceDate,
  parseApplyJoin,
  parseGroupEvent,
  parseRateUsage,
  siteEventFor,
  stravaGroupEventId,
  type StravaGroupEvent,
} from "@/lib/strava-joins";

const LOOP =
  "https://www.strava.com/clubs/2344393/group_events/3534972153596108018/occurrences/FQIW5PPyn7qc345iHBTUHxQWFAYUDBRaFAAAHBbA7YP_s2gAAA==";

describe("stravaGroupEventId", () => {
  it("reads the club event id as a string (it is beyond 2^53)", () => {
    expect(stravaGroupEventId(LOOP)).toBe("3534972153596108018");
    expect(stravaGroupEventId("https://strava.com/clubs/YRCMunich/group_events/3569046183855681106")).toBe(
      "3569046183855681106",
    );
    expect(stravaGroupEventId(" https://www.strava.com/clubs/YRCMunich/group_events/42?ref=x ")).toBe("42");
  });

  it("ignores links that are not a club event", () => {
    expect(stravaGroupEventId("https://www.strava.com/clubs/YRCMunich")).toBeNull();
    expect(stravaGroupEventId("https://www.strava.com/clubs/YRCMunich/group_events/12abc")).toBeNull();
    expect(stravaGroupEventId("https://evil.example/strava.com/clubs/1/group_events/2")).toBeNull();
    expect(stravaGroupEventId("https://www.strava.com.evil.example/clubs/1/group_events/2")).toBeNull();
    expect(stravaGroupEventId(null)).toBeNull();
    expect(stravaGroupEventId(undefined)).toBeNull();
  });

  it("spots a Strava link that misses the event part", () => {
    expect(isStravaLinkWithoutEvent("https://www.strava.com/clubs/YRCMunich")).toBe(true);
    expect(isStravaLinkWithoutEvent("https://strava.app.link/abc")).toBe(true);
    expect(isStravaLinkWithoutEvent(LOOP)).toBe(false);
    expect(isStravaLinkWithoutEvent("https://example.com/register")).toBe(false);
    expect(isStravaLinkWithoutEvent("not a url")).toBe(false);
    expect(isStravaLinkWithoutEvent(null)).toBe(false);
  });
});

describe("parseGroupEvent", () => {
  it("keeps the caller's joined flag, the next occurrences, frequency and zone", () => {
    expect(
      parseGroupEvent({
        id: 3534972153596108000,
        joined: true,
        upcoming_occurrences: ["2026-12-22T05:45:00Z", "nope"],
        frequency: "weekly",
        zone: "Europe/Berlin",
        organizing_athlete: { firstname: "Someone" },
      }),
    ).toEqual({ joined: true, occurrences: ["2026-12-22T05:45:00Z"], frequency: "weekly", zone: "Europe/Berlin" });
  });

  it("refuses anything without a joined flag", () => {
    expect(parseGroupEvent({ message: "Record Not Found" })).toBeNull();
    expect(parseGroupEvent([])).toBeNull();
    expect(parseGroupEvent(null)).toBeNull();
  });

  it("defaults the zone and frequency", () => {
    expect(parseGroupEvent({ joined: false })).toEqual({
      joined: false,
      occurrences: [],
      frequency: null,
      zone: "Europe/Berlin",
    });
  });
});

describe("occurrenceDate", () => {
  it("puts an instant on the event zone's calendar", () => {
    expect(occurrenceDate("2026-12-22T05:45:00Z")).toBe("2026-12-22");
    // 23:30 UTC is already the next day in Berlin.
    expect(occurrenceDate("2026-12-21T23:30:00Z", "Europe/Berlin")).toBe("2026-12-22");
    expect(occurrenceDate("2026-12-21T23:30:00Z", "Not/AZone")).toBe("2026-12-22");
    expect(occurrenceDate("garbage")).toBeNull();
  });
});

describe("siteEventFor", () => {
  const event = (over: Partial<StravaGroupEvent> = {}): StravaGroupEvent => ({
    joined: true,
    occurrences: ["2026-12-22T05:45:00Z"],
    frequency: "no_repeat",
    zone: "Europe/Berlin",
    ...over,
  });
  const weeks = [
    { id: "w1", eventDate: "2026-12-22" },
    { id: "w2", eventDate: "2026-12-29" },
    { id: "w3", eventDate: "2027-01-05" },
  ];

  it("a one-off Strava event linked from one site event: that event", () => {
    expect(siteEventFor(event(), [{ id: "one", eventDate: "2026-12-26" }])).toBe("one");
    expect(siteEventFor(event({ frequency: null, occurrences: [] }), [{ id: "one", eventDate: "x" }])).toBe("one");
  });

  it("a repeating Strava event: the site week of its next occurrence", () => {
    expect(siteEventFor(event({ frequency: "weekly" }), weeks)).toBe("w1");
    expect(siteEventFor(event({ frequency: "weekly", occurrences: ["2026-12-29T05:45:00Z"] }), weeks)).toBe("w2");
    // A single linked week still has to be the right date.
    expect(siteEventFor(event({ frequency: "weekly" }), [weeks[1]])).toBeNull();
  });

  it("several site rows on one event: by date, and only when it is unambiguous", () => {
    expect(siteEventFor(event({ frequency: null }), weeks)).toBe("w1");
    expect(siteEventFor(event({ occurrences: ["2027-02-01T05:45:00Z"] }), weeks)).toBeNull();
    expect(siteEventFor(event(), [weeks[0], { id: "dup", eventDate: "2026-12-22" }])).toBeNull();
    expect(siteEventFor(event({ occurrences: [] }), weeks)).toBeNull();
    expect(siteEventFor(event(), [])).toBeNull();
  });
});

describe("rate limits", () => {
  it("reads Strava's read limits, falling back to the overall ones", () => {
    const read = new Headers({
      "x-readratelimit-usage": "8,22",
      "x-readratelimit-limit": "200,2000",
      "x-ratelimit-usage": "9,30",
      "x-ratelimit-limit": "400,4000",
    });
    expect(parseRateUsage(read)).toEqual({ used15: 8, usedDay: 22, limit15: 200, limitDay: 2000 });
    const overall = new Headers({ "x-ratelimit-usage": "9,30", "x-ratelimit-limit": "400,4000" });
    expect(parseRateUsage(overall)).toEqual({ used15: 9, usedDay: 30, limit15: 400, limitDay: 4000 });
    expect(parseRateUsage(new Headers())).toBeNull();
    expect(parseRateUsage(new Headers({ "x-ratelimit-usage": "a,b", "x-ratelimit-limit": "1,2" }))).toBeNull();
  });

  it("keeps the sync under 60% of each window", () => {
    const rate = { used15: 100, usedDay: 500, limit15: 200, limitDay: 2000 };
    expect(hasRoom(null, 50)).toBe(true);
    expect(hasRoom(rate, 20)).toBe(true);
    expect(hasRoom(rate, 21)).toBe(false);
    expect(hasRoom({ ...rate, used15: 0, usedDay: 1195 }, 6)).toBe(false);
    expect(formatRateUsage(rate)).toBe("100/200,500/2000");
  });
});

describe("strava_apply_join results", () => {
  it("parses statuses and the number moved up", () => {
    expect(parseApplyJoin("e", { status: "registered", position: null, promoted: 0 })).toEqual({
      eventId: "e",
      status: "registered",
      promoted: 0,
    });
    expect(parseApplyJoin("e", { status: "cancelled", promoted: 2 })).toEqual({
      eventId: "e",
      status: "cancelled",
      promoted: 2,
    });
    expect(parseApplyJoin("e", { status: "weird" })).toBeNull();
    expect(parseApplyJoin("e", null)).toBeNull();
  });

  it("tells the member what changed", () => {
    expect(joinNotice("registered")).toMatch(/registered here too/);
    expect(joinNotice("waitlisted")).toMatch(/waitlist/);
    expect(joinNotice("cancelled")).toMatch(/cancelled/);
    expect(joinNotice("unchanged")).toBeNull();
  });
});

describe("describeSweep", () => {
  const base = { checked: 0, deferred: 0, changes: 0, calls: 0, errors: 0 };
  it("says what a run did, in the admin's words", () => {
    expect(describeSweep({ ...base, skipped: "running" })).toMatch(/already running/);
    expect(describeSweep({ ...base, skipped: "nobody" })).toBe("Nobody has Strava sync on yet.");
    expect(describeSweep({ ...base, skipped: "nothing_linked" })).toMatch(/No upcoming event/);
    expect(describeSweep({ ...base, checked: 1 })).toBe("Checked 1 member: no changes.");
    expect(describeSweep({ ...base, checked: 3, changes: 2, deferred: 4, errors: 1 })).toBe(
      "Checked 3 members: 2 changes. 4 more next run (Strava's rate limit). 1 couldn't be checked.",
    );
  });
});
