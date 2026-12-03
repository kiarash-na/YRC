import { describe, expect, it } from "vitest";

import {
  SITE_MEDIA_BY_KEY,
  SITE_MEDIA_SLOTS,
  SITE_PAGES,
  normalizeSlotItems,
  slotDefaults,
  withMedia,
  type SiteMediaKey,
  type SiteMediaSlot,
} from "@/lib/site-media";

const slot = (key: string) => SITE_MEDIA_BY_KEY.get(key)!;
const one = (s: SiteMediaSlot, item: Record<string, unknown>) => normalizeSlotItems(s, [item])?.[0];

const hero = slot("events.hero"); // fixed: 1 image
const reel = slot("home.hero.reel"); // video, 1–8
const gallery = slot("home.gallery"); // image, 3–16

describe("slot catalogue invariants", () => {
  it("every slot is well-formed", () => {
    for (const s of SITE_MEDIA_SLOTS) {
      expect(SITE_PAGES, s.key).toContain(s.page);
      expect(s.key, s.key).toMatch(/^[a-z]+(\.[a-z]+)+$/);
      expect(s.key.split(".")[0], s.key).toBe(s.page.toLowerCase());
      expect(s.min, s.key).toBeGreaterThanOrEqual(1);
      expect(s.min, s.key).toBeLessThanOrEqual(s.max);
      expect(s.defaults.length, s.key).toBeGreaterThanOrEqual(s.min);
      expect(s.defaults.length, s.key).toBeLessThanOrEqual(s.max);
      // Labels sit next to fixed cards: one per item.
      if (s.itemLabels) {
        expect(s.min, s.key).toBe(s.max);
        expect(s.itemLabels, s.key).toHaveLength(s.max);
      }
      for (const item of s.defaults) {
        expect(item.src, s.key).toMatch(/^\/YRC\//);
        expect(item.src, s.key).not.toMatch(/[\s?#]/);
      }
    }
  });

  it("image defaults describe their photo (accessibility), except the decorative hero still", () => {
    const decorative = new Set(["home.hero.still"]); // sits under the reel, which carries the alts
    for (const s of SITE_MEDIA_SLOTS.filter((x) => x.kind === "image" && !decorative.has(x.key))) {
      for (const item of s.defaults) expect(item.alt.trim(), `${s.key} ${item.src}`).not.toBe("");
    }
  });

  it("slotDefaults returns the built-ins and refuses unknown keys", () => {
    expect(slotDefaults("events.hero")).toBe(hero.defaults);
    expect(() => slotDefaults("nope.slot" as SiteMediaKey)).toThrow(/Unknown media slot/);
  });
});

describe("normalizeSlotItems", () => {
  it("rejects anything that isn't a list of objects", () => {
    for (const raw of [null, undefined, "x", 1, {}, { src: "/a.jpg" }]) {
      expect(normalizeSlotItems(hero, raw)).toBeNull();
    }
    expect(normalizeSlotItems(hero, [null])).toBeNull();
    expect(normalizeSlotItems(hero, ["/a.jpg"])).toBeNull();
    // One bad entry spoils the override (no silent shifting of cards).
    expect(normalizeSlotItems(gallery, [{ src: "/a.jpg" }, 5, { src: "/b.jpg" }, { src: "/c.jpg" }])).toBeNull();
  });

  it("requires an ImageKit path: leading slash, no spaces left, no query or hash", () => {
    for (const src of ["", "a.jpg", "https://evil.example/a.jpg", "javascript:alert(1)", "/a.jpg?tr=w-10", "/a.jpg#x", `/${"a".repeat(500)}`]) {
      expect(one(hero, { src, alt: "" }), src).toBeUndefined();
    }
    expect(one(hero, { src: `/${"a".repeat(499)}`, alt: "" })?.src).toHaveLength(500);
    expect(one(hero, { src: "  /a b/c.jpg  ", alt: "" })?.src).toBe("/a%20b/c.jpg");
  });

  it("drops items past the slot's max and enforces its min", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ src: `/g/${i}.jpg`, alt: "" }));
    expect(normalizeSlotItems(gallery, many)).toHaveLength(gallery.max);
    expect(normalizeSlotItems(gallery, many.slice(0, gallery.min))).toHaveLength(gallery.min);
    expect(normalizeSlotItems(gallery, many.slice(0, gallery.min - 1))).toBeNull();
  });

  it("types items by the slot, with an explicit type winning", () => {
    expect(one(reel, { src: "/v.mp4" })?.type).toBe("video");
    expect(one(reel, { src: "/still.jpg", type: "image" })?.type).toBeUndefined();
    expect(one(hero, { src: "/a.jpg" })?.type).toBeUndefined();
    expect(one(hero, { src: "/clip.mp4", type: "video" })?.type).toBe("video");
    expect(one(hero, { src: "/a.jpg", type: "flash" })?.type).toBeUndefined();
  });

  it("validates every optional field", () => {
    const item = one(reel, {
      src: "/v.mp4",
      alt: 42,
      updatedAt: "1789681291699",
      poster: "/p.jpg",
      start: "2",
      end: 600,
      position: "center 30%",
      width: 1600,
    });
    expect(item).toEqual({
      src: "/v.mp4",
      alt: "",
      type: "video",
      updatedAt: "1789681291699",
      poster: "/p.jpg",
      start: 2,
      end: 600,
      position: "center 30%",
      width: 1600,
    });
  });

  it("drops invalid optional fields instead of failing", () => {
    const item = one(reel, {
      src: "/v.mp4",
      alt: "x".repeat(300),
      updatedAt: "yesterday",
      poster: "https://evil.example/p.jpg",
      start: -1,
      end: 601,
      position: "50%;background:url(https://evil.example)",
      width: 199,
    });
    expect(item).toEqual({ src: "/v.mp4", alt: "x".repeat(200), type: "video" });
    expect(one(reel, { src: "/v.mp4", start: "", end: "abc" })).toEqual({ src: "/v.mp4", alt: "", type: "video" });
    expect(one(reel, { src: "/v.mp4", start: Infinity, end: NaN })).toEqual({ src: "/v.mp4", alt: "", type: "video" });
    expect(one(reel, { src: "/v.mp4", width: 1600.5 })?.width).toBeUndefined();
    expect(one(reel, { src: "/v.mp4", width: 4001 })?.width).toBeUndefined();
    expect(one(reel, { src: "/v.mp4", updatedAt: "1".repeat(21) })?.updatedAt).toBeUndefined();
    expect(one(reel, { src: "/v.mp4", position: "x".repeat(31) })?.position).toBeUndefined();
    // An end equal to the start is no clip at all.
    expect(one(reel, { src: "/v.mp4", start: 3, end: 3 })).toEqual({ src: "/v.mp4", alt: "", type: "video", start: 3 });
  });
});

describe("withMedia", () => {
  it("pairs cards with media by position and keeps the card's fields", () => {
    const cards = withMedia([{ title: "A" }, { title: "B" }], [{ src: "/1.jpg", alt: "one" }, { src: "/2.jpg", alt: "two" }]);
    expect(cards).toEqual([
      { title: "A", image: { src: "/1.jpg", alt: "one" } },
      { title: "B", image: { src: "/2.jpg", alt: "two" } },
    ]);
  });

  it("reuses the last item when there are more cards than media, and ignores extra media", () => {
    expect(withMedia([{}, {}, {}], [{ src: "/1.jpg", alt: "" }]).map((c) => c.image.src)).toEqual(["/1.jpg", "/1.jpg", "/1.jpg"]);
    expect(withMedia([{}], [{ src: "/1.jpg", alt: "" }, { src: "/2.jpg", alt: "" }])).toHaveLength(1);
  });

  it("every fixed slot's defaults fill its cards", () => {
    for (const s of SITE_MEDIA_SLOTS.filter((x) => x.itemLabels)) {
      const cards = withMedia(s.itemLabels!.map((label) => ({ label })), s.defaults);
      expect(cards.every((c) => c.image?.src), s.key).toBe(true);
    }
  });
});
