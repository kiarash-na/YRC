import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { pickSlides } = await import("@/lib/event-media");

const img = (src: string) => ({ src, type: "image" as const });

describe("pickSlides", () => {
  it("keeps the majority orientation, squares fit either, unknown shapes drop", () => {
    const media = [img("/cover.jpg"), img("/a.jpg"), img("/wide.jpg"), img("/sq.jpg"), img("/x.jpg")];
    const { orientation, items } = pickSlides(media, [0.75, 0.5625, 1.5, 1, null]);
    expect(orientation).toBe("portrait");
    expect(items.map((m) => m.src)).toEqual(["/cover.jpg", "/a.jpg", "/sq.jpg"]);
  });

  it("breaks a tie with the cover's orientation", () => {
    expect(pickSlides([img("/c"), img("/p")], [1.5, 0.75]).orientation).toBe("landscape");
    expect(pickSlides([img("/c"), img("/l")], [0.75, 1.5]).orientation).toBe("portrait");
  });
});
