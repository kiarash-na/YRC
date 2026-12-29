import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { AUDIO_BITRATE, SHRINK_ABOVE_BYTES, VIDEO_UPLOAD_LIMIT, shrinkPlan, whyShrink } from "@/lib/video-shrink";

const bytesFor = (plan: { videoBitrate: number }, seconds: number) => ((plan.videoBitrate + AUDIO_BITRATE) * seconds) / 8;

describe("shrinkPlan", () => {
  it("brings a 4K landscape clip down to 1080p at up to 6 Mbps", () => {
    const plan = shrinkPlan({ duration: 30, width: 3840, height: 2160 });
    expect(plan).toEqual({ ok: true, width: 1920, height: 1080, resize: { width: 1920 }, videoBitrate: 6_000_000 });
  });

  it("scales a portrait clip by its height and keeps the shape", () => {
    const plan = shrinkPlan({ duration: 20, width: 2160, height: 3840 });
    expect(plan).toMatchObject({ ok: true, width: 1080, height: 1920, resize: { height: 1920 } });
  });

  it("keeps the size of a clip that is already 1080p or smaller", () => {
    expect(shrinkPlan({ duration: 60, width: 1080, height: 1920 })).toMatchObject({ ok: true, resize: null });
    expect(shrinkPlan({ duration: 60, width: 640, height: 360 })).toMatchObject({ ok: true, width: 640, height: 360, resize: null });
  });

  it("fits long clips under the limit with a lower bitrate and size", () => {
    const plan = shrinkPlan({ duration: 8 * 60, width: 3840, height: 2160 });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(bytesFor(plan, 8 * 60)).toBeLessThan(VIDEO_UPLOAD_LIMIT);
    expect(plan.width).toBeLessThanOrEqual(1280);
    expect(plan.videoBitrate).toBeGreaterThanOrEqual(700_000);
  });

  it("always stays under the limit while it says ok", () => {
    for (const seconds of [5, 30, 90, 180, 300, 600]) {
      const plan = shrinkPlan({ duration: seconds, width: 1920, height: 1080 });
      if (plan.ok) expect(bytesFor(plan, seconds)).toBeLessThan(VIDEO_UPLOAD_LIMIT);
    }
  });

  it("asks to trim a clip that is too long to fit", () => {
    const plan = shrinkPlan({ duration: 30 * 60, width: 1920, height: 1080 });
    expect(plan).toMatchObject({ ok: false });
    if (!plan.ok) expect(plan.error).toMatch(/trim it to under \d+ minutes/);
  });

  it("refuses a clip it can't measure", () => {
    expect(shrinkPlan({ duration: 0, width: 1920, height: 1080 }).ok).toBe(false);
    expect(shrinkPlan({ duration: Number.NaN, width: 1920, height: 1080 }).ok).toBe(false);
  });

  it("keeps output sides even (encoders need it)", () => {
    const plan = shrinkPlan({ duration: 30, width: 3000, height: 1999 });
    expect(plan.ok && plan.width % 2 === 0 && plan.height % 2 === 0).toBe(true);
  });
});

describe("whyShrink", () => {
  const h264 = readFileSync("tests/fixtures/clip-with-place.mov");
  const h265 = readFileSync("tests/fixtures/clip-h265.mp4");
  /** The same clip with a box of nothing at its end, so it is over the limit. */
  const large = (clip: Buffer) => {
    const free = new Uint8Array(SHRINK_ABOVE_BYTES + 1);
    new DataView(free.buffer).setUint32(0, free.length);
    free.set(Buffer.from("free"), 4);
    return [new Uint8Array(clip), free];
  };
  const why = (parts: Uint8Array[], name = "clip.mp4") => whyShrink(new File(parts as BlobPart[], name, { type: "video/mp4" }));

  it("leaves a small H.264 clip alone", async () => {
    expect(await why([new Uint8Array(h264)])).toBeNull();
  });
  it("re-encodes H.265 of any size for its codec", async () => {
    expect(await why([new Uint8Array(h265)])).toBe("codec");
    expect(await why(large(h265))).toBe("codec");
  });
  it("re-encodes a large H.264 clip for its size", async () => {
    expect(await why(large(h264))).toBe("size");
  });
});
