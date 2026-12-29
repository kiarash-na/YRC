import "server-only";

import { env } from "cloudflare:workers";

import { CROPS, mediaKey, WIDTHS, type Crop } from "@/lib/media";
import { checkClip, ClipError, patched } from "@/lib/mp4";
import { pictureSize, withoutMetadata } from "@/lib/picture-bytes";

/*
 * Photos and clips in our bucket (docs/system/media.md):
 *
 *   YRC/…               the original, as it was uploaded. Never leaves the Worker.
 *   web/YRC/…           a copy fit to go out: clips without place and camera,
 *                       or a smaller master for a photo the binding can't take.
 *   sizes/<size>/YRC/…  finished sizes, each made once.
 *
 * What is made remembers which original it came from (`from`): another
 * original under the same name means new sizes.
 */

export interface Size {
  /** Its folder below sizes/. */
  id: string;
  width: number;
  height?: number;
  /** Which part a crop keeps; without it the whole picture is shown. */
  crop?: string;
  format: "webp" | "jpeg" | "png";
  quality?: number;
  blur?: number;
}

const QUALITY = 80;
const cropped = (id: string, width: number, height: number, crop: string): Size => ({ id, width, height, crop, format: "jpeg", quality: 85 });

const SHARE = cropped("share", 1200, 630, "share");
/** The sizes of /media/<size>/…; anything else is a 404. */
const PUBLIC = new Map<string, Size>(
  [
    ...WIDTHS.flatMap((width): Size[] => [
      { id: `w${width}`, width, format: "webp", quality: QUALITY },
      ...Object.entries(CROPS).map(([crop, [w, h]]): Size => ({
        id: `w${width}-${crop}`, width, height: Math.round((width * h) / w), crop, format: "webp", quality: QUALITY,
      })),
    ]),
    { id: "blur", width: 48, format: "webp", quality: 40, blur: 2 } satisfies Size,
    SHARE,
    { id: "design-png", width: 2160, format: "png" } satisfies Size,
    { id: "design-jpeg", width: 2160, format: "jpeg", quality: 90 } satisfies Size,
  ].map((size) => [size.id, size]),
);
export const publicSize = (id: string): Size | undefined => PUBLIC.get(id);

/** Sizes that only our own code asks for. */
export const FOR_AGENT: Size = { id: "agent", width: 1568, height: 1568, format: "jpeg", quality: 80 };
export const FOR_MAIL: Size = { id: "mail", width: 2880, height: 2880, format: "jpeg", quality: 88 };
/** A PNG stays one: as a JPEG its see-through parts would turn white. */
export const FOR_MAIL_PNG: Size = { id: "mail-png", width: 2880, height: 2880, format: "png" };
export const forDesign = (width: number, height: number) => cropped(`studio-${width}x${height}`, width, height, `${width}x${height}`);

/**
 * Which part of these photos a crop shows, from left/top (0) to right/bottom
 * (1), so they stay as they always were. Everywhere else Cloudflare looks for
 * the most interesting part itself.
 */
const ISTANBUL = "YRC/Events/Upcoming/Istanbul Marathon 2025";
const KEEP: Record<string, { x: number; y: number }> = {
  [`4x5 ${ISTANBUL}/M05.jpg`]: { x: 0.48, y: 0.5 },
  "4x5 YRC/Community/photo_2026-11-16_18-56-58.jpg": { x: 0.5, y: 0 },
  "4x5 YRC/Community/IMG_2475.JPG": { x: 0.5, y: 1 },
  "3x4 YRC/Events/TRAILS. SKILLS. COFFEE. Event/IMG_2795-poster.jpg": { x: 0.5, y: 0.26 },
  [`3x2 ${ISTANBUL}/03.jpg`]: { x: 0, y: 0.5 },
  "share YRC/Community/photo_5877443723178741686_w.jpg": { x: 0.5, y: 1 },
};

const web = (key: string) => `web/${key}`;
/** Also changes when we change how a size is made. */
const madeFrom = (original: string, size: Size, key: string) =>
  [original, size.width, size.height, size.quality, size.blur, JSON.stringify(gravityOf(size, key)), size.crop && "own-shape"].join(" ");
const cropPart = (keep?: { x: number; y: number }) => (keep ? { ...keep, mode: "remainder" as const } : ("auto" as const));
const gravityOf = (size: Size, key: string) => (size.crop ? cropPart(KEEP[`${size.crop} ${key}`]) : undefined);
const made = (size: Size, key: string) => `sizes/${size.id}/${key}`;
const mime = (size: Size) => `image/${size.format}`;

/** What a file's sizes are made from: the copy for the web when there is one, else the original. */
async function source(key: string): Promise<{ key: string; from: string } | null> {
  const [original, copy] = await Promise.all([env.MEDIA.head(key), env.MEDIA.head(web(key))]);
  const there = copy ?? original;
  // Both count: a new original without a new copy must not show the old picture's sizes as its own.
  return there && { key: there.key, from: [original?.etag, copy?.etag].filter(Boolean).join("+") };
}

export interface Picture {
  bytes: Uint8Array;
  type: string;
  /** False when this is another size, because the right one couldn't be made. */
  exact: boolean;
}

/** Draws a size. A crop always has the shape asked for, also of a photo smaller than the size. */
async function make(from: string, key: string, size: Size): Promise<Uint8Array> {
  const { bytes, got } = await draw(from, key, size);
  if (!size.crop || !size.height || Math.abs((got.width * size.height) / size.width - got.height) <= 1) return bytes;
  // Nothing is enlarged: a smaller photo came back in its own shape. Ask for the largest crop it has room for.
  const room = Math.min(1, got.width / size.width, got.height / size.height);
  const smaller = { ...size, width: Math.max(1, Math.round(size.width * room)), height: Math.max(1, Math.round(size.height * room)) };
  return (await draw(from, key, smaller)).bytes;
}

async function draw(from: string, key: string, size: Size): Promise<{ bytes: Uint8Array; got: { width: number; height: number } }> {
  const file = await env.MEDIA.get(from);
  if (!file) throw new Error("the file is gone");
  const gravity = gravityOf(size, key);
  const picture = await env.IMAGES.input(file.body)
    .transform({
      width: size.width,
      ...(size.height ? { height: size.height } : {}),
      fit: size.crop ? "crop" : "scale-down",
      ...(gravity ? { gravity } : {}),
      ...(size.blur ? { blur: size.blur } : {}),
    })
    .output({ format: mime(size) as "image/webp", ...(size.quality ? { quality: size.quality } : {}), anim: false });
  const answer = picture.response();
  if (!answer.ok) throw new Error((await answer.text()).slice(0, 200));
  const bytes = withoutMetadata(new Uint8Array(await answer.arrayBuffer()));
  const got = pictureSize(bytes);
  if (!got) throw new Error("what came back isn't a picture");
  return { bytes, got };
}

async function store(bytes: Uint8Array, key: string, size: Size, original: string): Promise<void> {
  await env.MEDIA.put(made(size, key), bytes, { httpMetadata: { contentType: mime(size) }, customMetadata: { from: madeFrom(original, size, key) } });
}

/** Error 9422: no more new sizes this month. */
const isLimit = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 9422 || (error instanceof Error && error.message.includes("9422"));

/** Other finished sizes, the most similar first: same crop, then the whole picture; larger ones first. */
function similar(size: Size): Size[] {
  const by = (crop?: Crop) =>
    WIDTHS.toSorted((a, b) => Number(a < size.width) - Number(b < size.width) || Math.abs(a - size.width) - Math.abs(b - size.width))
      .map((width) => PUBLIC.get(crop ? `w${width}-${crop}` : `w${width}`)!)
      .filter((other) => other.id !== size.id);
  return size.crop && size.crop in CROPS ? [...by(size.crop as Crop), ...by()] : by();
}

/**
 * A photo in one size: the stored one, or made now and stored. When it can't
 * be made (the month's limit, a broken file), the most similar finished one.
 * Null when there is no such photo, or nothing to show for it.
 */
export async function picture(path: string, size: Size): Promise<Picture | null> {
  const key = mediaKey(path);
  if (!key) return null;
  const [there, finished] = await Promise.all([source(key), env.MEDIA.get(made(size, key))]);
  if (!there) return null;
  if (finished && finished.customMetadata?.from === madeFrom(there.from, size, key)) {
    return { bytes: new Uint8Array(await finished.arrayBuffer()), type: mime(size), exact: true };
  }
  try {
    const bytes = await make(there.key, key, size);
    await store(bytes, key, size, there.from).catch((error) => console.error("media: a size wasn't stored:", size.id, error));
    return { bytes, type: mime(size), exact: true };
  } catch (error) {
    console.error("media: a size couldn't be made:", size.id, key, error instanceof Error ? error.message : error);
  }
  // The one from an earlier original is still better than none.
  for (const other of finished ? [size] : similar(size)) {
    const file = await env.MEDIA.get(made(other, key));
    if (file) return { bytes: new Uint8Array(await file.arrayBuffer()), type: mime(other), exact: false };
  }
  return null;
}

/** Width ÷ height as shown (turned the right way), or null. */
export async function pictureRatio(path: string): Promise<number | null> {
  const small = await picture(path, PUBLIC.get("w128")!);
  const size = small && pictureSize(small.bytes);
  return size ? size.width / size.height : null;
}

/** Changes when we change what is taken out of a clip. */
const cleanedFrom = (etag: string) => `${etag} 2`;
export const isClip = (key: string) => /\.(mov|mp4|m4v)$/i.test(key);

/** Makes the copy of a clip that may go out. Throws ClipError when it can't be cleaned. */
async function cleanCopy(key: string): Promise<{ codec: string } | null> {
  const original = await env.MEDIA.head(key);
  if (!original) return null;
  const { patches, codec } = await checkClip(async (offset, length) => {
    const part = await env.MEDIA.get(key, { range: { offset, length: Math.min(length, original.size - offset) } });
    if (!part) throw new Error("the file is gone");
    return new Uint8Array(await part.arrayBuffer());
  }, original.size);
  const file = await env.MEDIA.get(key, { onlyIf: { etagMatches: original.etag } });
  if (!file || !("body" in file)) throw new Error("the file changed meanwhile");
  const { readable, writable } = new FixedLengthStream(original.size);
  await Promise.all([
    file.body.pipeThrough(patched(patches)).pipeTo(writable),
    env.MEDIA.put(web(key), readable, { httpMetadata: { contentType: "video/mp4" }, customMetadata: { from: cleanedFrom(original.etag) } }),
  ]);
  return { codec };
}

/**
 * A clip as it may go out, whole or in part. The copy is made at the upload;
 * for older files with the first visit. One without `from` was put there by hand.
 * Null when there is none, or it can't be cleaned; any other trouble throws.
 */
export async function clip(path: string, range?: Headers): Promise<R2ObjectBody | null> {
  const key = mediaKey(path);
  if (!key || !isClip(key)) return null;
  const [original, copy] = await Promise.all([env.MEDIA.head(key), env.MEDIA.head(web(key))]);
  if (!original && !copy) return null;
  if (!copy || (original && copy.customMetadata?.from && copy.customMetadata.from !== cleanedFrom(original.etag))) {
    try {
      await cleanCopy(key);
    } catch (error) {
      if (!(error instanceof ClipError)) throw error;
      console.error("media: a clip couldn't be cleaned:", key, error.message);
      return null;
    }
  }
  return env.MEDIA.get(web(key), range ? { range } : {});
}

/** How the clip that goes out is encoded ("avc1" is H.264), or null when that can't be told. */
export async function clipCodec(path: string): Promise<string | null> {
  const key = mediaKey(path);
  if (!key || !isClip(key)) return null;
  const file = (await env.MEDIA.head(web(key))) ?? (await env.MEDIA.head(key));
  if (!file) return null;
  try {
    const { codec } = await checkClip(async (offset, length) => {
      const part = await env.MEDIA.get(file.key, { range: { offset, length: Math.min(length, file.size - offset) } });
      return part ? new Uint8Array(await part.arrayBuffer()) : new Uint8Array();
    }, file.size);
    return codec;
  } catch {
    return null;
  }
}

/** Whether a photo or clip is there. */
export async function mediaExists(path: string): Promise<boolean> {
  const key = mediaKey(path);
  return key !== null && (await source(key)) !== null;
}

/** The file itself is the trouble. The message completes "… can't be used: ". */
export class PhotoError extends Error {}

/**
 * Looks at a file that was just stored and gets it ready to go out. Throws a
 * ClipError or PhotoError when it can't be used.
 */
export async function prepare(key: string, type: "image" | "video"): Promise<{ width?: number; height?: number; codec?: string }> {
  if (type === "video") {
    const done = await cleanCopy(key);
    if (!done) throw new Error("it wasn't stored");
    return done;
  }
  const file = await env.MEDIA.get(key);
  if (!file) throw new Error("it wasn't stored");
  let info: ImageInfoResponse;
  try {
    info = await env.IMAGES.info(file.body);
  } catch {
    throw new PhotoError("it isn't a photo we can read");
  }
  // Two sizes at once: they show whether the photo can really be read, and stand in if a later one fails.
  let shown: { width: number; height: number } | null = null;
  try {
    for (const id of ["w1920", "w128"]) {
      const size = PUBLIC.get(id)!;
      const bytes = await make(key, key, size);
      await store(bytes, key, size, file.etag);
      shown ??= pictureSize(bytes);
    }
  } catch (error) {
    // The month's limit isn't the photo's fault.
    if (!isLimit(error)) throw new PhotoError("it isn't a photo we can read");
  }
  return shown ?? ("width" in info ? { width: info.width, height: info.height } : {});
}

/** Takes a file away for good, with everything ever made from it. */
export async function removeWithSizes(key: string): Promise<void> {
  // What is there, not what we make today: a size may have been dropped from the list.
  const { delimitedPrefixes } = await env.MEDIA.list({ prefix: "sizes/", delimiter: "/" });
  await env.MEDIA.delete([key, web(key), ...delimitedPrefixes.map((folder) => folder + key)]);
}
