import { describe, expect, it } from "vitest";

import type { EventItem } from "@/lib/content-shared";
import { buildEventIcs } from "@/lib/ics";

const NOW = new Date(Date.UTC(2026, 11, 3, 9, 5, 7));

const event = (overrides: Partial<EventItem> = {}): EventItem => ({
  id: "00000000-0000-4000-8000-000000000001",
  slug: "long-run-20261208",
  title: "Long run",
  excerpt: "Easy kilometres by the river.",
  cover: "/YRC/Events/cover.jpg",
  date: "2026-12-08",
  location: "Tempelhofer Feld",
  city: "Berlin",
  category: "long-run",
  content: "",
  ...overrides,
});

const ics = (overrides: Partial<EventItem> = {}, siteUrl = "https://yasrise.run") =>
  buildEventIcs(event(overrides), siteUrl, NOW);

/** Physical lines (folded), without the trailing empty one. */
const physical = (text: string) => text.split("\r\n").slice(0, -1);
/** RFC 5545 unfolding: CRLF + one space joins a continuation line. */
const unfold = (text: string) => text.replace(/\r\n /g, "");
/** A logical content line of the VEVENT (or the calendar), by property name. */
const prop = (text: string, name: string) => {
  const lines = unfold(text).split("\r\n");
  const event = lines.slice(lines.indexOf("BEGIN:VEVENT"));
  return [...event, ...lines].find((line) => line.startsWith(`${name}:`) || line.startsWith(`${name};`));
};

describe("buildEventIcs", () => {
  it("is a CRLF-terminated VCALENDAR with one VEVENT", () => {
    const out = ics();
    expect(out.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(out.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(out.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/); // no bare LF/CR anywhere
    expect(out.match(/^BEGIN:VEVENT$/gm)).toHaveLength(1);
    expect(prop(out, "VERSION")).toBe("VERSION:2.0");
    expect(prop(out, "UID")).toBe("UID:long-run-20261208@yasrise.run");
    expect(prop(out, "DTSTAMP")).toBe("DTSTAMP:20261203T090507Z");
    expect(prop(out, "URL")).toBe("URL:https://yasrise.run/events/long-run-20261208");
  });

  it("embeds the Europe/Berlin zone (CET/CEST, last Sundays of March/October)", () => {
    const out = ics();
    expect(out).toContain("BEGIN:VTIMEZONE\r\nTZID:Europe/Berlin\r\n");
    expect(out).toContain("TZOFFSETTO:+0200\r\nTZNAME:CEST\r\nDTSTART:19700329T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU");
    expect(out).toContain("TZOFFSETTO:+0100\r\nTZNAME:CET\r\nDTSTART:19701025T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU");
  });

  describe("all-day events (no start time)", () => {
    it("ends on the day after (DTEND is exclusive)", () => {
      const out = ics();
      expect(prop(out, "DTSTART")).toBe("DTSTART;VALUE=DATE:20261208");
      expect(prop(out, "DTEND")).toBe("DTEND;VALUE=DATE:20261209");
    });

    it("spans multi-day events to the day after the last day", () => {
      const out = ics({ date: "2026-10-30", endDate: "2026-11-01" });
      expect(prop(out, "DTSTART")).toBe("DTSTART;VALUE=DATE:20261030");
      expect(prop(out, "DTEND")).toBe("DTEND;VALUE=DATE:20261102");
    });

    it("rolls over months, years and leap days", () => {
      expect(prop(ics({ date: "2026-12-31" }), "DTEND")).toBe("DTEND;VALUE=DATE:20270101");
      expect(prop(ics({ date: "2028-02-28" }), "DTEND")).toBe("DTEND;VALUE=DATE:20280229");
      expect(prop(ics({ date: "2027-02-28" }), "DTEND")).toBe("DTEND;VALUE=DATE:20270301");
      expect(prop(ics({ date: "2026-04-30" }), "DTEND")).toBe("DTEND;VALUE=DATE:20260501");
    });
  });

  describe("timed events (Berlin wall clock)", () => {
    it("uses TZID=Europe/Berlin, not UTC, and defaults to two hours", () => {
      const out = ics({ startTime: "06:30" });
      expect(prop(out, "DTSTART")).toBe("DTSTART;TZID=Europe/Berlin:20261208T063000");
      expect(prop(out, "DTEND")).toBe("DTEND;TZID=Europe/Berlin:20261208T083000");
      expect(out).not.toMatch(/DTSTART[^\r]*Z\r\n/);
    });

    it("keeps wall-clock times across the DST switch (the zone does the maths)", () => {
      // 29 March 2026 is the CEST switch: still 07:00 local in the file.
      expect(prop(ics({ date: "2026-03-29", startTime: "07:00" }), "DTSTART")).toBe(
        "DTSTART;TZID=Europe/Berlin:20260329T070000",
      );
    });

    it("accepts Postgres times with seconds and uses the duration", () => {
      const out = ics({ startTime: "18:15:00", durationMinutes: 75 });
      expect(prop(out, "DTSTART")).toBe("DTSTART;TZID=Europe/Berlin:20261208T181500");
      expect(prop(out, "DTEND")).toBe("DTEND;TZID=Europe/Berlin:20261208T193000");
    });

    it("rolls the end past midnight, month and year", () => {
      expect(prop(ics({ date: "2026-12-31", startTime: "23:30", durationMinutes: 90 }), "DTEND")).toBe(
        "DTEND;TZID=Europe/Berlin:20270101T010000",
      );
      expect(prop(ics({ date: "2028-02-28", startTime: "22:00", durationMinutes: 180 }), "DTEND")).toBe(
        "DTEND;TZID=Europe/Berlin:20280229T010000",
      );
      // A two-day camp, 48 h.
      expect(prop(ics({ date: "2026-11-29", startTime: "09:00", durationMinutes: 48 * 60 }), "DTEND")).toBe(
        "DTEND;TZID=Europe/Berlin:20261201T090000",
      );
    });
  });

  describe("text escaping (RFC 5545 §3.3.11)", () => {
    it("escapes backslashes, semicolons, commas and newlines", () => {
      const out = ics({ title: "Run, eat; repeat \\ done\nnext" });
      expect(prop(out, "SUMMARY")).toBe("SUMMARY:Run\\, eat\\; repeat \\\\ done\\nnext");
    });

    it("strips CRs so no value can start a new property", () => {
      const injected = ics({
        title: "Run\r\nATTENDEE:mailto:victim@example.com\r\nX",
        location: "Park\rORGANIZER:mailto:x@example.com",
        excerpt: "a\r\nEND:VEVENT\r\nBEGIN:VEVENT",
      });
      const lines = unfold(injected).split("\r\n");
      expect(lines.some((l) => l.startsWith("ATTENDEE"))).toBe(false);
      expect(lines.filter((l) => l.startsWith("ORGANIZER"))).toHaveLength(1);
      expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
      expect(prop(injected, "SUMMARY")).toBe("SUMMARY:Run\\nATTENDEE:mailto:victim@example.com\\nX");
    });

    it("uses the meeting point when set, else the location, with the city", () => {
      expect(prop(ics(), "LOCATION")).toBe("LOCATION:Tempelhofer Feld\\, Berlin");
      expect(prop(ics({ meetingPoint: "Gate 3; by the café" }), "LOCATION")).toBe(
        "LOCATION:Gate 3\\; by the café\\, Berlin",
      );
    });

    it("describes the event with its brief, link and sign-off", () => {
      const description = prop(
        ics({ distanceKm: 21.1, elevationGainM: 120, routeNotes: "Two loops", whatToBring: "Water", coachTips: "Start slow" }),
        "DESCRIPTION",
      )!;
      expect(description).toBe(
        "DESCRIPTION:Easy kilometres by the river.\\n\\nDistance: 21.1 km\\nElevation: +120 m\\n" +
          "Route: Two loops\\nBring: Water\\nTips: Start slow\\n\\n" +
          "https://yasrise.run/events/long-run-20261208\\n— YRC · Yas Rise Community · yasrise.run",
      );
      // Without a brief there's no empty brief block.
      expect(prop(ics(), "DESCRIPTION")).toBe(
        "DESCRIPTION:Easy kilometres by the river.\\n\\nhttps://yasrise.run/events/long-run-20261208\\n— YRC · Yas Rise Community · yasrise.run",
      );
      // 0 km is still a distance.
      expect(prop(ics({ distanceKm: 0 }), "DESCRIPTION")).toContain("Distance: 0 km");
    });
  });

  describe("line folding", () => {
    const long = {
      title: "Ä".repeat(30) + " — Sonntagslauf mit Kaffee ☕️ und 🏃‍♀️🏃‍♂️ " + "x".repeat(120),
      excerpt: "Lorem ipsum, dolor; sit amet. ".repeat(20),
    };

    it("keeps every physical line within 75 octets", () => {
      for (const line of physical(ics(long))) {
        expect(new TextEncoder().encode(line).length, line).toBeLessThanOrEqual(75);
      }
    });

    it("never splits a UTF-8 character, and unfolds back to the original value", () => {
      const out = ics(long);
      expect(out).not.toContain("�");
      for (const line of physical(out)) {
        // A lone surrogate would mean a code point was cut in half.
        expect(line).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
      }
      expect(prop(out, "SUMMARY")).toBe(`SUMMARY:${long.title}`);
    });

    it("folds with CRLF + a space: every physical line is a property or a continuation", () => {
      const lines = physical(ics(long));
      expect(lines.filter((l) => l.startsWith(" ")).length).toBeGreaterThan(2);
      for (const line of lines) expect(line, line).toMatch(/^([A-Z-]+[:;]| )/);
    });
  });

  it("trims trailing slashes from the site URL", () => {
    expect(prop(ics({}, "https://localhost:3001///"), "URL")).toBe("URL:https://localhost:3001/events/long-run-20261208");
  });
});
