import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { pickSlides } = await import("@/lib/event-media");

const img = (src: string) => ({ src, type: "image" as const });
const clip = (src: string) => ({ src, type: "video" as const });

describe("pickSlides (edge cases)", () => {
  it("leaves out everything when no shape can be read", () => {
    expect(pickSlides([img("/a"), clip("/b")], [null, null])).toEqual({ orientation: "portrait", items: [] });
  });

  it("lets squares join either orientation, and treats near-square (±5%) as square", () => {
    const media = [img("/cover"), img("/sq"), img("/near")];
    expect(pickSlides(media, [1.5, 1, 1.04]).items.map((m) => m.src)).toEqual(["/cover", "/sq", "/near"]);
    expect(pickSlides(media, [0.6, 1, 0.96]).items.map((m) => m.src)).toEqual(["/cover", "/sq", "/near"]);
    expect(pickSlides([img("/a"), img("/b")], [0.94, 1.06]).items.map((m) => m.src)).toEqual(["/a"]);
  });

  it("keeps a video by its poster's shape and preserves order", () => {
    const media = [img("/cover"), clip("/v1"), img("/wide"), clip("/v2")];
    const { orientation, items } = pickSlides(media, [0.75, 0.5625, 1.78, 0.5625]);
    expect(orientation).toBe("portrait");
    expect(items.map((m) => m.src)).toEqual(["/cover", "/v1", "/v2"]);
  });

  it("can drop the cover when the gallery outvotes it", () => {
    const { orientation, items } = pickSlides([img("/cover"), img("/a"), img("/b")], [0.75, 1.5, 1.5]);
    expect(orientation).toBe("landscape");
    expect(items.map((m) => m.src)).toEqual(["/a", "/b"]);
  });
});
