/**
 * What gets smaller in the admin's browser before it goes to the media library.
 *
 * A request to our Worker may carry 100 MB, and phone clips (4K, or a minute
 * of 1080p) are often bigger. A clip over SHRINK_ABOVE_BYTES, one in H.265
 * (which many browsers don't play) and a WebM (which we can't clean) is
 * re-encoded with the browser's own WebCodecs (through mediabunny, loaded only
 * then) to H.264 MP4, at most 1080p, at a bitrate that fits the limit. Smaller
 * files also load faster on the public pages.
 *
 * The plans are the pure part (unit-tested); the rest runs in the browser only.
 */

/** Photos above this are made smaller first: Cloudflare Images reads 20 MB. */
export const MAX_IMAGE_BYTES = 20_000_000;
/** The most one upload can hold. */
export const VIDEO_UPLOAD_LIMIT = 100_000_000;
/** Clips above this are shrunk first. */
export const SHRINK_ABOVE_BYTES = 40_000_000;
/** The shrunk file aims for this much of the limit (container overhead, VBR). */
const TARGET_SHARE = 0.85;
const MAX_VIDEO_BITRATE = 6_000_000;
const MIN_VIDEO_BITRATE = 700_000;
export const AUDIO_BITRATE = 128_000;

export type ShrinkPlan =
  | {
      ok: true;
      /** The output size. */
      width: number;
      height: number;
      /** What to ask the converter for: one side (the other follows the shape), or nothing to keep the size. */
      resize: { width: number } | { height: number } | null;
      videoBitrate: number;
      /** Leaves the sound out. */
      silent?: boolean;
    }
  | { ok: false; error: string };

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * How to re-encode a clip of `duration` seconds shown at `width`×`height` so
 * it ends up under `maxBytes`: the bitrate the budget allows (≤ 6 Mbps), and
 * a long side of 1920, 1280 or 960 px to suit it. Never upscales.
 */
export function shrinkPlan(input: { duration: number; width: number; height: number; maxBytes?: number }): ShrinkPlan {
  const { duration, width, height, maxBytes = VIDEO_UPLOAD_LIMIT } = input;
  if (!(duration > 0) || !(width > 0) || !(height > 0)) {
    return { ok: false, error: "couldn't read the clip's length or size" };
  }
  const budget = (maxBytes * TARGET_SHARE * 8) / duration - AUDIO_BITRATE;
  const videoBitrate = Math.floor(Math.min(MAX_VIDEO_BITRATE, budget));
  if (videoBitrate < MIN_VIDEO_BITRATE) {
    const minutes = Math.max(1, Math.floor((maxBytes * TARGET_SHARE * 8) / (MIN_VIDEO_BITRATE + AUDIO_BITRATE) / 60));
    return { ok: false, error: `it's too long to fit; trim it to under ${minutes} minutes` };
  }
  const longSide = videoBitrate >= 2_500_000 ? 1920 : videoBitrate >= 1_200_000 ? 1280 : 960;
  const landscape = width >= height;
  const side = landscape ? width : height;
  if (side <= longSide) return { ok: true, width: even(width), height: even(height), resize: null, videoBitrate };
  const scale = longSide / side;
  const out = { width: even(width * scale), height: even(height * scale) };
  return { ok: true, ...out, resize: landscape ? { width: out.width } : { height: out.height }, videoBitrate };
}

/** The home page's background reel: every visitor loads it, so about 2 Mbps and no sound. */
export function reelPlan(input: { duration: number; width: number; height: number }): ShrinkPlan {
  const plan = shrinkPlan(input);
  return plan.ok ? { ...plan, videoBitrate: Math.min(plan.videoBitrate, 2_000_000), silent: true } : plan;
}

export class ShrinkError extends Error {}

/**
 * Why a clip has to be re-encoded, or null when it can go up as it is. "codec"
 * (not H.264, so not every browser plays it) counts more than "size".
 */
export async function whyShrink(file: File): Promise<"size" | "codec" | "container" | null> {
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (start[0] === 0x1a && start[1] === 0x45) return "container"; // WebM
  const size = file.size > SHRINK_ABOVE_BYTES ? "size" : null;
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const codec = await (await input.getPrimaryVideoTrack())?.getCodec();
    return codec && codec !== "avc" ? "codec" : size;
  } catch {
    return size;
  } finally {
    input.dispose();
  }
}

/** A JPEG of at most 6000 px from a photo the browser can read, else null. */
export async function shrinkPhoto(file: File): Promise<File | null> {
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, 6000 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    return blob && blob.size <= MAX_IMAGE_BYTES ? new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" }) : null;
  } catch {
    return null;
  }
}

/**
 * The clip re-encoded to fit the upload limit, as an .mp4 File. Throws
 * ShrinkError with a reason the admin can act on (unsupported browser or
 * codec, too long). `onProgress` gets 0–100.
 */
export async function shrinkVideo(
  file: File,
  onProgress?: (percent: number) => void,
  planFor: typeof reelPlan = shrinkPlan,
): Promise<File> {
  if (typeof window === "undefined" || typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") {
    throw new ShrinkError("this browser can't re-encode video (try a current Chrome, Edge or Safari)");
  }
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new ShrinkError("there's no video track in it");
    if (!(await track.canDecode())) throw new ShrinkError("this browser can't read its video format");
    const plan = planFor({
      duration: await input.computeDuration(),
      width: track.displayWidth,
      height: track.displayHeight,
    });
    if (!plan.ok) throw new ShrinkError(plan.error);

    const quality = new mb.Quality({ bitrate: plan.videoBitrate });
    if (!(await mb.canEncodeVideo("avc", { width: plan.width, height: plan.height, quality }))) {
      throw new ShrinkError("this browser can't encode H.264 video");
    }
    const audioCodec = (await mb.canEncodeAudio("aac")) ? "aac" : "opus";
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const conversion = await mb.Conversion.init({
      input,
      output,
      tracks: "primary",
      showWarnings: false,
      video: {
        ...plan.resize,
        codec: "avc",
        quality,
        forceTranscode: true,
      },
      audio: plan.silent ? { discard: true } : { codec: audioCodec, quality: new mb.Quality({ bitrate: AUDIO_BITRATE }) },
    });
    if (!conversion.isValid) {
      const reasons = conversion.discardedTracks.map((d) => d.reason).join(", ");
      throw new ShrinkError(`it can't be converted here (${reasons || "unsupported"})`);
    }
    conversion.onProgress = (progress) => onProgress?.(Math.round(progress * 100));
    await conversion.execute();
    const buffer = output.target.buffer;
    if (!buffer) throw new ShrinkError("the converted clip came out empty");
    return new File([buffer], `${file.name.replace(/\.[^.]+$/, "")}.mp4`, { type: "video/mp4" });
  } catch (error) {
    if (error instanceof ShrinkError) throw error;
    console.error("Shrinking the video failed:", error);
    throw new ShrinkError("re-encoding it failed in this browser");
  } finally {
    input.dispose();
  }
}
