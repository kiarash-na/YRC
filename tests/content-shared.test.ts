import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  WEEKLY_HORIZON,
  formatDate,
  formatShortDate,
  formatTime,
  formatWeekday,
  mediaTypeOf,
  normalizeEventGallery,
  routeGpxUrl,
  weekLabel,
  weekOfMonth,
} from "@/lib/content-shared";

afterEach(() => vi.unstubAllEnvs());

describe("event categories", () => {
  it("label every category, and nothing else", () => {
    expect(Object.keys(EVENT_CATEGORY_LABELS).sort()).toEqual([...EVENT_CATEGORIES].sort());
    for (const category of EVENT_CATEGORIES) expect(EVENT_CATEGORY_LABELS[category].trim()).not.toBe("");
    expect(new Set(EVENT_CATEGORIES).size).toBe(EVENT_CATEGORIES.length);
  });
});

describe("mediaTypeOf", () => {
  it("knows every video extension, any case, ignoring the query", () => {
    for (const path of ["/a.mov", "/a.MP4", "/a.m4v", "/a.webm", "/a.mp4?tr=orig-true", "/dir.mp4/a.MOV"]) {
      expect(mediaTypeOf(path), path).toBe("video");
    }
  });

  it("treats everything else as an image", () => {
    for (const path of ["/a.jpg", "/a.HEIC", "/a.png?x=.mp4", "/a.mp4.jpg", "/a", "/movie", "/a.mp3"]) {
      expect(mediaTypeOf(path), path).toBe("image");
    }
  });
});

describe("normalizeEventGallery (edge cases)", () => {
  it("returns [] for anything that isn't an array", () => {
    for (const raw of [undefined, null, "", "/a.jpg", 42, {}, { src: "/a.jpg" }]) {
      expect(normalizeEventGallery(raw)).toEqual([]);
    }
  });

  it("skips null, non-string src and relative or absolute URLs", () => {
    expect(
      normalizeEventGallery([
        null,
        { src: null },
        { src: 42 },
        { src: "" },
        { src: "   " },
        { src: "relative/a.jpg" },
        { src: "http://evil.example/a.jpg" },
        { src: "javascript:alert(1)" },
        { src: "/ok.jpg" },
      ]),
    ).toEqual([{ src: "/ok.jpg", type: "image" }]);
  });

  it("keeps an explicit type over the extension, and ignores unknown types", () => {
    expect(normalizeEventGallery([{ src: "/clip.jpg", type: "video" }])[0].type).toBe("video");
    expect(normalizeEventGallery([{ src: "/clip.mov", type: "audio" }])[0].type).toBe("video");
    expect(normalizeEventGallery([{ src: "/still.png", type: "<script>" }])[0].type).toBe("image");
  });

  it("only keeps a poster that is an ImageKit path, and drops blank alts", () => {
    expect(normalizeEventGallery([{ src: "/a.mov", poster: "https://evil.example/p.jpg", alt: "   " }])).toEqual([
      { src: "/a.mov", type: "video" },
    ]);
    expect(normalizeEventGallery([{ src: "/a.mov", poster: "  /p.jpg  " }])[0].poster).toBe("/p.jpg");
  });

  it("caps paths at 500 characters and alts at 200", () => {
    expect(normalizeEventGallery([{ src: `/${"a".repeat(500)}` }])).toEqual([]);
    expect(normalizeEventGallery([{ src: `/${"a".repeat(499)}` }])).toHaveLength(1);
    expect(normalizeEventGallery([{ src: "/a.jpg", alt: "x".repeat(300) }])[0].alt).toHaveLength(200);
  });

  it("keeps only the fields it knows", () => {
    const [item] = normalizeEventGallery([{ src: "/a.jpg", onerror: "alert(1)", style: "x", width: 5 }]);
    expect(Object.keys(item).sort()).toEqual(["src", "type"]);
  });
});

describe("routeGpxUrl", () => {
  it("points at the public event-routes bucket", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    expect(routeGpxUrl("routes/abc.gpx")).toBe(
      "https://project.supabase.co/storage/v1/object/public/event-routes/routes/abc.gpx",
    );
  });
});

describe("date formatting", () => {
  it("formats ISO dates in en-GB without shifting the day", () => {
    expect(formatDate("2026-10-17")).toBe("17 October 2026");
    expect(formatDate("2026-01-01")).toBe("1 January 2026");
    expect(formatDate("2026-12-31")).toBe("31 December 2026");
    expect(formatDate("2028-02-29")).toBe("29 February 2028");
  });

  it("names weekdays and short dates", () => {
    expect(formatWeekday("2026-11-12")).toBe("Thursday");
    expect(formatWeekday("2026-03-29")).toBe("Sunday"); // DST switch day
    // ICU versions differ on the comma ("Tue, 24 Nov" / "Tue 24 Nov").
    expect(formatShortDate("2026-11-24")).toMatch(/^Tue,? 24 Nov$/);
  });

  it("cuts Postgres times to HH:MM", () => {
    expect(formatTime("07:00:00")).toBe("07:00");
    expect(formatTime("18:30")).toBe("18:30");
  });
});

describe("week of the month", () => {
  it("counts weeks from the day of the month (1–7 is week 1)", () => {
    expect(weekOfMonth("2026-11-01")).toEqual({ month: "Nov", week: 1 });
    expect(weekOfMonth("2026-11-07").week).toBe(1);
    expect(weekOfMonth("2026-11-28").week).toBe(4);
    expect(weekOfMonth("2026-11-29").week).toBe(5);
    expect(weekOfMonth("2026-12-31").week).toBe(5);
    expect(weekLabel("2027-01-05")).toBe("Jan · Week 1");
  });

  it("keeps six weeks of a series open", () => {
    expect(WEEKLY_HORIZON).toBe(6);
  });
});
