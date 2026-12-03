import { describe, expect, it, vi } from "vitest";

import type { EventItem, EventSummary, PostSummary } from "@/lib/content-shared";

// The DB loaders aren't called here — only their pure helpers.
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => ({}) }));
const { splitWeekly, toEventSummary } = await import("@/lib/events-db");
const { getAllTags, getPostsByTag } = await import("@/lib/posts-db");

const ev = (slug: string, date: string, extra: Partial<EventSummary> = {}): EventSummary =>
  ({ id: `id-${slug}`, slug, date, title: slug, ...extra }) as EventSummary;

describe("splitWeekly (edge cases)", () => {
  it("handles an empty list", () => {
    expect(splitWeekly([])).toEqual({ oneOff: [], weekly: [] });
  });

  it("keeps separate series apart and in first-seen order", () => {
    const { oneOff, weekly } = splitWeekly([
      ev("tue-20261208", "2026-12-08", { recurrence: "weekly", seriesSlug: "tue" }),
      ev("thu-20261210", "2026-12-10", { recurrence: "weekly", seriesSlug: "thu" }),
      ev("tue-20261215", "2026-12-15", { recurrence: "weekly", seriesSlug: "tue" }),
    ]);
    expect(oneOff).toEqual([]);
    expect(weekly.map((s) => [s.seriesSlug, s.dates.map((d) => d.date)])).toEqual([
      ["tue", ["2026-12-08", "2026-12-15"]],
      ["thu", ["2026-12-10"]],
    ]);
  });

  it("folds a series whose latest week stopped being weekly (series_slug still set)", () => {
    const { oneOff, weekly } = splitWeekly([
      ev("tue-20261208", "2026-12-08", { recurrence: "weekly", seriesSlug: "tue" }),
      ev("tue-20261215", "2026-12-15", { recurrence: null, seriesSlug: "tue" }),
    ]);
    expect(oneOff).toEqual([]);
    expect(weekly[0].dates).toHaveLength(2);
  });

  it("groups a weekly event without a series slug under its own slug", () => {
    const { weekly } = splitWeekly([ev("solo", "2026-12-08", { recurrence: "weekly" })]);
    expect(weekly).toHaveLength(1);
    expect(weekly[0].dates).toEqual([{ id: "id-solo", slug: "solo", date: "2026-12-08" }]);
  });

  it("represents a series by its first (soonest) row and keeps its fields", () => {
    const { weekly } = splitWeekly([
      ev("tue-20261208", "2026-12-08", { recurrence: "weekly", seriesSlug: "tue", title: "Tuesday run" }),
      ev("tue-20261215", "2026-12-15", { recurrence: "weekly", seriesSlug: "tue", title: "Changed later" }),
    ]);
    expect(weekly[0].title).toBe("Tuesday run");
    expect(weekly[0].slug).toBe("tue-20261208");
  });

  it("doesn't mutate its input", () => {
    const input = [ev("tue-20261208", "2026-12-08", { recurrence: "weekly", seriesSlug: "tue" })];
    const copy = structuredClone(input);
    splitWeekly(input);
    expect(input).toEqual(copy);
  });
});

describe("toEventSummary", () => {
  it("drops the body and nothing else", () => {
    const event = { ...ev("x", "2026-12-08"), content: "# Body" } as EventItem;
    const summary = toEventSummary(event);
    expect("content" in summary).toBe(false);
    expect(summary).toEqual(ev("x", "2026-12-08"));
    expect(event.content).toBe("# Body"); // input untouched
  });
});

describe("journal tags", () => {
  const post = (slug: string, tags: string[]) => ({ slug, tags }) as PostSummary;
  const posts = [post("c", ["trail", "berlin"]), post("b", []), post("a", ["race", "berlin", "trail"])];

  it("lists distinct tags alphabetically", () => {
    expect(getAllTags(posts)).toEqual(["berlin", "race", "trail"]);
    expect(getAllTags([])).toEqual([]);
  });

  it("filters by exact tag and keeps the input order (newest first)", () => {
    expect(getPostsByTag(posts, "trail").map((p) => p.slug)).toEqual(["c", "a"]);
    expect(getPostsByTag(posts, "Trail")).toEqual([]);
    expect(getPostsByTag(posts, "none")).toEqual([]);
  });
});
