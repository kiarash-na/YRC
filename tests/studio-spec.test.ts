import { describe, expect, it } from "vitest";

import { brandBrief, BRAND } from "@/lib/brand";
import {
  decodeSpec,
  designFileName,
  encodeSpec,
  normalizeSpec,
  renderUrl,
  SpecError,
  TEMPLATE_EXAMPLES,
  TEMPLATE_IDS,
} from "@/lib/studio/spec";

describe("Studio design specs", () => {
  it("accepts every template's example", () => {
    for (const id of TEMPLATE_IDS) {
      const spec = normalizeSpec(TEMPLATE_EXAMPLES[id]);
      expect(spec.template).toBe(id);
      expect(spec.format).toBe("post");
      expect(spec.yellow).toBe(true);
    }
  });

  it("cleans text and applies defaults", () => {
    const spec = normalizeSpec({ template: "announcement", title: "  Trail \r\n  Season  ", text: "a   b", meta: ["", " x "] });
    expect(spec.title).toBe("Trail\nSeason");
    expect(spec.titleStyle).toBe("mix");
    expect(spec.text).toBe("a b");
    expect(normalizeSpec({ template: "photo-title", title: "YRC", photo: "/YRC/a.jpg" }).titleStyle).toBe("hollow");
  });

  it("refuses what can't be drawn", () => {
    const bad = [
      {},
      { template: "flyer", title: "x" },
      { template: "lineup", title: "x" },
      { template: "photo-title", title: "x" },
      { template: "photo-title", title: "x", photo: "/YRC/run.mp4" },
      { template: "photo-title", title: "x", photo: "https://example.com/a.jpg" },
      { template: "photo-title", title: "x", photo: "/YRC/../secret.jpg" },
      { template: "announcement", title: "a\nb\nc\nd\ne" },
      { template: "announcement", title: "x".repeat(81) },
      { template: "announcement", title: "x", format: "reel" },
      { template: "event-poster", title: "x", meta: ["a", "b", "c", "d"] },
      { template: "announcement", title: "x", titleStyle: "bold" },
    ];
    for (const input of bad) expect(() => normalizeSpec(input), JSON.stringify(input)).toThrow(SpecError);
  });

  it("round-trips through the URL, umlauts included", () => {
    const spec = normalizeSpec({ template: "event-poster", title: "Lauf\nam Fluss", details: [{ label: "Treffpunkt", value: "Brücke" }] });
    const encoded = encodeSpec(spec);
    expect(encoded).toMatch(/^[\w-]+$/);
    expect(decodeSpec(encoded)).toEqual(spec);
    expect(renderUrl(spec)).toBe(`/admin/studio/render?spec=${encoded}`);
    expect(() => decodeSpec("not*base64")).toThrow(SpecError);
    expect(() => decodeSpec(encodeSpec({ ...spec, template: "nope" } as never))).toThrow(SpecError);
  });

  it("names saved files after the template, size and title", () => {
    expect(designFileName(normalizeSpec({ template: "event-poster", format: "story", title: "Sunday\nLong Run" }))).toBe("event-poster-story-sunday-long-run.png");
    expect(designFileName(normalizeSpec({ template: "announcement", title: "Läufe!" }))).toBe("announcement-post-laufe.png");
  });
});

describe("brand brief", () => {
  it("carries the one accent and the voice for the Agent", () => {
    const brief = brandBrief();
    expect(brief).toContain(BRAND.accent);
    expect(brief).toContain("Mansalva");
    expect(brief).toContain("@yrc_munich");
  });
});
