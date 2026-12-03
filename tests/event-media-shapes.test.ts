import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/components/imagekit", () => ({ buildSrc: () => "" }));

const { imageRatio, pickSlides } = await import("@/lib/event-media");

const img = (src: string) => ({ src, type: "image" as const });
const clip = (src: string) => ({ src, type: "video" as const });

function png(width: number, height: number, length = 24) {
  const bytes = new Uint8Array(length);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

/** SOI + the given segments ([marker, payload]) + a SOF of h × w. */
function jpeg(h: number, w: number, { sof = 0xc0, before = [] as [number, number[]][] } = {}) {
  const out = [0xff, 0xd8];
  for (const [marker, payload] of before) out.push(0xff, marker, 0, payload.length + 2, ...payload);
  out.push(0xff, sof, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0, 0, 0);
  return new Uint8Array(out);
}

describe("imageRatio (edge cases)", () => {
  it("reads PNG sizes, including from a sub-array view", () => {
    expect(imageRatio(png(1920, 1080))).toBeCloseTo(16 / 9);
    const padded = new Uint8Array(40);
    padded.set(png(400, 300), 8);
    expect(imageRatio(padded.subarray(8))).toBeCloseTo(4 / 3);
  });

  it("returns null for zero-sized or truncated PNGs", () => {
    expect(imageRatio(png(0, 100))).toBeNull();
    expect(imageRatio(png(100, 0))).toBeNull();
    expect(imageRatio(png(100, 100).subarray(0, 20))).toBeNull();
  });

  it("reads baseline and progressive JPEGs, skipping tables before the frame", () => {
    expect(imageRatio(jpeg(1080, 1920))).toBeCloseTo(16 / 9);
    expect(imageRatio(jpeg(1024, 576, { sof: 0xc2 }))).toBeCloseTo(576 / 1024);
    // DHT (C4), DQT (DB) and an EXIF APP1 come first in camera files.
    const before: [number, number[]][] = [
      [0xe1, Array(30).fill(1)],
      [0xdb, Array(65).fill(2)],
      [0xc4, Array(20).fill(3)],
    ];
    expect(imageRatio(jpeg(300, 400, { before }))).toBeCloseTo(4 / 3);
  });

  it("returns null for broken, truncated, zero-sized or foreign data", () => {
    expect(imageRatio(new Uint8Array())).toBeNull();
    expect(imageRatio(jpeg(0, 400))).toBeNull();
    expect(imageRatio(jpeg(300, 400).subarray(0, 8))).toBeNull();
    // A segment that doesn't start with 0xFF.
    expect(imageRatio(new Uint8Array([0xff, 0xd8, 0x00, 0xe0, 0, 4, 0, 0, 0, 0, 0, 0]))).toBeNull();
    // GIF / WebP headers aren't read.
    expect(imageRatio(new TextEncoder().encode("GIF89a\x10\x00\x10\x00..........."))).toBeNull();
    expect(imageRatio(new TextEncoder().encode("RIFF....WEBPVP8 ............"))).toBeNull();
  });

  it("terminates on a zero-length segment loop", () => {
    const bytes = new Uint8Array(64).fill(0);
    bytes.set([0xff, 0xd8]);
    for (let i = 2; i < 60; i += 2) bytes.set([0xff, 0xe0], i); // length bytes read as 0xFF E0…
    expect(() => imageRatio(bytes)).not.toThrow();
  });
});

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
