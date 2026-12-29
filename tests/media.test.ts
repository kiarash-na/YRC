import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { blurUrl, imageAttributes, mediaKey, mediaPath, pictureUrl, videoUrl } from "@/lib/media";
import { checkClip, ClipError, patched } from "@/lib/mp4";
import { fileKind, pictureSize, withoutMetadata } from "@/lib/picture-bytes";

import { photo } from "./helpers/pictures";

const widths = (srcSet = "") => [...srcSet.matchAll(/ (\d+)w(?:,|$)/g)].map((match) => Number(match[1]));
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

describe("addresses", () => {
  it("reads stored paths, encoded or not", () => {
    expect(mediaKey("/YRC/My%20run/a%20(1).jpg")).toBe("YRC/My run/a (1).jpg");
    expect(mediaKey("/YRC/My run/a (1).jpg?x=1")).toBe("YRC/My run/a (1).jpg");
    expect(mediaKey("/YRC/Community/clip.MP4/ik-thumbnail.jpg")).toBe("YRC/Community/clip-poster.jpg");
    expect(mediaPath("YRC/My run/a#1.jpg")).toBe("/YRC/My%20run/a%231.jpg");
  });

  it.each(["/web/YRC/a.jpg", "/YRC/../secret", "/YRC/%2e%2e/secret", "/YRC//a.jpg", "/YRC/", "/YRC/%zz.jpg", "/x.jpg", "/YRC/a\\b.jpg", "/YRC/%00.jpg"])(
    "never leaves our folder: %s",
    (path) => {
      expect(mediaKey(path)).toBeNull();
      expect(pictureUrl(path, 640)).toBe("");
    },
  );

  it("are safe inside url(…)", () => {
    expect(blurUrl("/YRC/a%20(1)'.jpg")).toBe("/media/blur/YRC/a%20%281%29%27.jpg");
    expect(videoUrl("/YRC/c.mp4")).toBe("/media/video/YRC/c.mp4");
  });

  it("offers the widths that can matter", () => {
    const full = imageAttributes({ src: "/YRC/a.jpg", sizes: "100vw" })!;
    expect(widths(full.srcSet)).toEqual([640, 828, 1080, 1200, 1920, 2880]);
    expect(full.src).toBe("/media/w1200/YRC/a.jpg");
    expect(widths(imageAttributes({ src: "/YRC/a.jpg", sizes: "(min-width: 768px) 33vw, 100vw" })!.srcSet)[0]).toBe(256);
    expect(widths(imageAttributes({ src: "/YRC/a.jpg", sizes: "64px" })!.srcSet)[0]).toBe(128);
    expect(imageAttributes({ src: "/YRC/a.jpg", width: 200 })!.srcSet).toBe("/media/w256/YRC/a.jpg 1x, /media/w640/YRC/a.jpg 2x");
    expect(imageAttributes({ src: "/YRC/a.jpg", sizes: "50vw", crop: "4x5" })!.src).toBe("/media/w1200-4x5/YRC/a.jpg");
    expect(imageAttributes({ src: "https://example.test/a.jpg" })).toEqual({ src: "https://example.test/a.jpg" });
    expect(imageAttributes({ src: "nonsense" })).toBeNull();
  });
});

describe("what a file is", () => {
  const box = (brand: string) => new Uint8Array(Buffer.from(`\0\0\0\x18ftyp${brand}`, "latin1"));
  it("goes by its content", async () => {
    expect(fileKind(await photo(4, 4))).toMatchObject({ type: "image", ext: "jpg" });
    expect(fileKind(await photo(4, 4, "png"))?.ext).toBe("png");
    expect(fileKind(await photo(4, 4, "webp"))?.ext).toBe("webp");
    expect(fileKind(box("heic"))).toMatchObject({ type: "image", ext: "heic" });
    expect(fileKind(box("qt  "))).toMatchObject({ type: "video", ext: "mov" });
    expect(fileKind(box("isom"))?.ext).toBe("mp4");
    for (const other of ["<svg xmlns=…", "<!doctype html>", "%PDF-1.7", ""]) expect(fileKind(new TextEncoder().encode(other))).toBeNull();
    expect(fileKind(box("avif"))).toBeNull();
  });

  it("knows the size of what we make", async () => {
    for (const format of ["jpeg", "png", "webp"] as const) expect(pictureSize(await photo(40, 30, format))).toEqual({ width: 40, height: 30 });
    expect(pictureSize(new Uint8Array())).toBeNull();
    expect(pictureSize((await photo(40, 30)).subarray(0, 12))).toBeNull();
    // Broken lengths come to an end.
    const loop = new Uint8Array(64).fill(0);
    loop.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(pictureSize(loop)).toBeNull();
  });

  it.each(["jpeg", "png", "webp"] as const)("takes place and author out of a %s", async (format) => {
    const before = await photo(40, 30, format);
    expect(text(before)).toContain("SECRET-NOTE");
    const after = withoutMetadata(before);
    expect(text(after)).not.toContain("SECRET-NOTE");
    expect(text(after)).not.toMatch(/Exif|EXIF|eXIf/);
    expect(pictureSize(after)).toEqual({ width: 40, height: 30 });
    if (format === "webp") expect(new DataView(after.buffer, after.byteOffset).getUint32(4, true)).toBe(after.length - 8);
  });
});

describe("clips", () => {
  const original = new Uint8Array(readFileSync("tests/fixtures/clip-with-place.mov"));
  const check = (bytes: Uint8Array) => checkClip(async (start, length) => bytes.slice(start, start + length), bytes.length);
  /** In pieces of 7 bytes, so every patch crosses a border. */
  async function clean(bytes: Uint8Array) {
    const { patches } = await check(bytes);
    const pieces = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    });
    return new Uint8Array(await new Response(pieces.pipeThrough(patched(patches)) as BodyInit).arrayBuffer());
  }

  it("lose the place, the notes and the GPS track, and nothing else", async () => {
    expect(text(original)).toMatch(/\+48\.0001/);
    expect(text(original)).toMatch(/GPS 48\.0001/);
    const copy = await clean(original);
    expect(copy.length).toBe(original.length);
    expect(text(copy)).not.toMatch(/48\.0001|secret note|Lavf/);
    expect((await check(copy)).codec).toBe("avc1");
    // Picture and sound: the compressed frames are still there, byte for byte.
    const frames = text(original).indexOf("x264 - core");
    if (frames > 0) expect(text(copy).slice(frames, frames + 200)).toBe(text(original).slice(frames, frames + 200));
  });

  it("lose the time of the recording", async () => {
    const dated = original.slice();
    const found: number[] = [];
    for (const name of ["mvhd", "tkhd", "mdhd"]) {
      for (let at = text(dated).indexOf(name); at >= 0; at = text(dated).indexOf(name, at + 4)) {
        found.push(at);
        dated.fill(0x5a, at + 8, at + 16);
      }
    }
    expect(found.length).toBeGreaterThanOrEqual(5);
    const copy = await clean(dated);
    // The GPS track is blanked whole, its boxes included; the others only lose their times.
    for (const at of found) expect(copy.slice(at + 8, at + 16)).toEqual(new Uint8Array(8));
    expect(text(copy)).toContain("mvhd");
    expect(copy.slice(found[0] + 16, found[0] + 24)).toEqual(original.slice(found[0] + 16, found[0] + 24));
  });

  it("refuses what it can't clean", async () => {
    await expect(check(original.slice(0, 900))).rejects.toThrow(ClipError);
    await expect(check(new Uint8Array(Buffer.from("\0\0\0\x10ftypisom\0\0\0\0", "latin1")))).rejects.toThrow("no video");
    await expect(check(new Uint8Array(40).fill(1))).rejects.toThrow(ClipError);
  });
});
