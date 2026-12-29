import "server-only";

import { env, exports } from "cloudflare:workers";

import type { Admin } from "@/db/access";
import { mediaTexts } from "@/db/content";
import { isOn } from "@/db/switches";
import { mediaKey, mediaPath } from "@/lib/media";
import { agentUploadsIn, isAgentUpload, MEDIA_FOLDERS, withMovedPaths, type MediaFields } from "@/lib/media-folders";
import { isClip, PhotoError, prepare, removeWithSizes } from "@/lib/media-store";
import { ClipError } from "@/lib/mp4";
import { fileKind } from "@/lib/picture-bytes";
import { SITE_MEDIA_SLOTS } from "@/lib/site-media";
import { MAX_IMAGE_BYTES, VIDEO_UPLOAD_LIMIT } from "@/lib/video-shrink";

/**
 * The media library: our bucket as folders, uploads into it, taking a file out
 * of it, and copying the Agent's uploads into their folders (src/lib/media-folders.ts). How files go
 * out: src/lib/media-store.ts.
 */

export class MediaLibraryError extends Error {}
export const UPLOADS_OFF = "Uploads to the media library are switched off here.";

const uploadsOn = () => isOn("media_writes");

/** "/YRC/My run/" → "YRC/My run"; null for anything outside our folder. */
function folderKey(folder: string): string | null {
  const plain = folder.replace(/\/+$/, "");
  if (/^\/?YRC$/.test(plain)) return "YRC";
  return mediaKey(plain);
}

const LONGEST_NAME = 80;

/** A name nobody has yet: "IMG 12 (1).HEIC" → "IMG-12-1_k3x9….heic", with the ending of what it really is. */
function freshName(fileName: string, ext: string): string {
  const base = fileName
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, LONGEST_NAME);
  return `${base || "file"}_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}.${ext}`;
}

export interface Uploaded {
  path: string;
  name: string;
  width?: number;
  height?: number;
  /** Of a clip, e.g. "avc1" (H.264) or "hvc1" (H.265). */
  codec?: string;
}

/**
 * Stores a file of `size` bytes in `folder`. What it is, its content says, not
 * its name. It is kept only if it can also be shown. Throws MediaLibraryError.
 */
export async function storeUpload(body: ReadableStream<Uint8Array>, size: number, fileName: string, folder: string): Promise<Uploaded> {
  if (!(await uploadsOn())) throw new MediaLibraryError(UPLOADS_OFF);
  const inFolder = folderKey(folder);
  if (!inFolder) throw new MediaLibraryError("That folder isn't in the media library.");
  if (!(size > 0)) throw new MediaLibraryError("The file is empty.");

  const reader = body.getReader();
  const first: Uint8Array[] = [];
  let read = 0;
  while (read < 32) {
    const { done, value } = await reader.read();
    if (done) break;
    first.push(value);
    read += value.length;
  }
  const head = new Uint8Array(32);
  let at = 0;
  for (const part of first) {
    head.set(part.subarray(0, 32 - at), at);
    at = Math.min(32, at + part.length);
  }
  const stop = async (message: string) => {
    await reader.cancel().catch(() => {});
    return new MediaLibraryError(message);
  };
  const kind = fileKind(head);
  if (!kind) throw await stop("Only photos (JPG, PNG, WebP, GIF, HEIC) and videos (MP4, MOV) can go into the library.");
  const limit = kind.type === "image" ? MAX_IMAGE_BYTES : VIDEO_UPLOAD_LIMIT;
  if (size > limit) throw await stop(`That's over ${Math.round(limit / 1_000_000)} MB.`);

  const name = freshName(fileName, kind.ext);
  const key = `${inFolder}/${name}`;
  const { readable, writable } = new FixedLengthStream(size);
  const copying = (async () => {
    const writer = writable.getWriter();
    try {
      for (const part of first) await writer.write(part);
      for (let next = await reader.read(); !next.done; next = await reader.read()) await writer.write(next.value);
      await writer.close();
    } catch (error) {
      await writer.abort(error).catch(() => {});
      throw error;
    }
  })();
  try {
    await Promise.all([copying, env.MEDIA.put(key, readable, { httpMetadata: { contentType: kind.mime } })]);
  } catch (error) {
    console.error("media: an upload stopped:", error instanceof Error ? error.message : error);
    await removeWithSizes(key).catch(() => {});
    throw new MediaLibraryError("The upload stopped halfway. Try again.");
  }
  try {
    const { width, height, codec } = await prepare(key, kind.type);
    return { path: mediaPath(key), name, ...(width && height ? { width, height } : {}), ...(codec ? { codec } : {}) };
  } catch (error) {
    await removeWithSizes(key).catch(() => {});
    if (error instanceof ClipError || error instanceof PhotoError) throw new MediaLibraryError(`That file can't be used: ${error.message}.`);
    throw error;
  }
}

/** Stores a file the server made (a Studio design). Throws MediaLibraryError. */
export async function uploadFile(bytes: Uint8Array, fileName: string, folder: string): Promise<Uploaded> {
  return storeUpload(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream(), bytes.length, fileName, folder);
}

export interface LibraryFile {
  path: string;
  name: string;
  type: "image" | "video";
  size: number;
}
export interface LibraryView {
  /** Folder names directly inside. */
  folders: string[];
  files: LibraryFile[];
  /** More files match than are shown. */
  more: boolean;
}

const SHOWN = 200;

/** What lies in a folder, or with `search` every file below it whose path contains the words. Newest first. */
export async function listLibrary(folder: string, search = ""): Promise<LibraryView> {
  const inFolder = folderKey(folder);
  if (!inFolder) throw new MediaLibraryError("That folder isn't in the media library.");
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const prefix = `${inFolder}/`;
  const folders: string[] = [];
  const found: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page: R2Objects = await env.MEDIA.list({ prefix, cursor, ...(words.length ? {} : { delimiter: "/" }) });
    folders.push(...page.delimitedPrefixes.map((name) => name.slice(prefix.length, -1)));
    found.push(...page.objects.filter(({ key }) => !key.endsWith("/") && words.every((word) => key.toLowerCase().includes(word))));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  found.sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime() || a.key.localeCompare(b.key));
  return {
    folders: folders.sort((a, b) => a.localeCompare(b)),
    files: found.slice(0, SHOWN).map(({ key, size }) => ({
      path: mediaPath(key),
      name: key.split("/").pop() ?? key,
      type: isClip(key) ? "video" : "image",
      size,
    })),
    more: found.length > SHOWN,
  };
}

/** Copies one stored file; false when there is none. */
async function copy(from: string, to: string): Promise<boolean> {
  const file = await env.MEDIA.get(from);
  if (!file) return false;
  await env.MEDIA.put(to, file.body, { httpMetadata: file.httpMetadata, customMetadata: file.customMetadata });
  return true;
}

/**
 * Copies files into `folder`. Returns old path → new path for each copied one;
 * a file that couldn't be copied is left out (keep its old path). The old ones
 * stay: the Agent may use the same photo for a post, then a design, then a story.
 */
export async function copyFiles(paths: readonly string[], folder: string): Promise<Map<string, string>> {
  const moved = new Map<string, string>();
  const inFolder = folderKey(folder);
  const pending = [...new Set(paths)].filter((path) => path && !path.startsWith(`${folder}/`));
  if (!pending.length || !inFolder || !(await uploadsOn())) return moved;
  for (const path of pending) {
    const from = mediaKey(path);
    if (!from) continue;
    const to = `${inFolder}/${from.split("/").pop()}`;
    try {
      const there = await env.MEDIA.head(to);
      if (there && there.etag !== (await env.MEDIA.head(from))?.etag) continue;
      if (!there && !(await copy(from, to))) continue;
      // The clip as it goes out; if this fails it's made again when asked for.
      if (isClip(from)) await copy(`web/${from}`, `web/${to}`).catch(() => false);
      moved.set(path, mediaPath(to));
    } catch (error) {
      console.error("media: a file wasn't moved:", error instanceof Error ? error.message : error);
    }
  }
  return moved;
}

/**
 * Copies a change's chat uploads into `folder` and returns the fields with
 * their new paths (unchanged when nothing needed filing), plus old → new.
 */
export async function fileUploads<T extends MediaFields>(
  fields: T,
  folder: string,
): Promise<{ fields: T; moved: Record<string, string> }> {
  const pending = agentUploadsIn(fields);
  if (pending.length === 0) return { fields, moved: {} };
  const moved = await copyFiles(pending, folder);
  return { fields: withMovedPaths(fields, moved), moved: Object.fromEntries(moved) };
}

/** Paths that stand in the code: the share picture, the Studio's example and the logos (tests/media-in-code.test.ts). */
const IN_CODE = ["YRC/Community/photo_5877443723178741686_w.jpg", "YRC/Community/IMG_2469.JPG"];
export const standsInCode = (key: string): boolean => key.startsWith(`${MEDIA_FOLDERS.brand.slice(1)}/`) || IN_CODE.includes(key);

/** A text with every path in it as the bucket names it. */
const plainPaths = (text: string) =>
  text
    .replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
      try {
        return decodeURIComponent(encoded);
      } catch {
        return encoded;
      }
    })
    // How a clip's still was once asked for (mediaKey).
    .replace(/\.(?:mp4|mov|m4v)\/ik-thumbnail\.jpg/gi, "-poster.jpg");

/** Where a file is used, in words for the admin. */
async function usesOf(as: Admin, key: string): Promise<string[]> {
  const uses = SITE_MEDIA_SLOTS.filter((slot) => slot.defaults.some((item) => [item.src, item.poster].some((path) => path && mediaKey(path) === key))).map(
    (slot) => `the built-in picture of “${slot.label}”`,
  );
  if (standsInCode(key)) uses.push("the site's own code");
  const labels = new Map(SITE_MEDIA_SLOTS.map((slot) => [slot.key, slot.label]));
  for (const { kind, name, text } of await mediaTexts(as)) {
    if (!plainPaths(text).includes(key)) continue;
    uses.push(kind === "box" ? `the box “${labels.get(name) ?? name}”` : `the ${kind} “${name}”`);
  }
  return uses;
}

/**
 * Whether a file can be a clip's still. The browser sends it as
 * "<clip>-poster.jpg" and it gets ten characters of its own (freshName):
 * run_1a….mov and run-poster_9f….jpg.
 */
function looksLikeStillOf(clipName: string): (name: string) => boolean {
  const base = clipName.replace(/\.[^.]*$/, "").replace(/_[0-9a-f]{10}$/, "");
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // "run (1).mov" is stored as run-1, its still as run-1--poster. A long name loses its end.
  const cut = `${base}-poster`.slice(0, LONGEST_NAME);
  const pattern = new RegExp(`^(?:${literal(base)}[-.]*-poster|${literal(cut)})(?:_[0-9a-f]{10})?\\.jpe?g$`, "i");
  return (name) => pattern.test(name);
}

/**
 * Takes a photo or clip down: the original, its copy for the web, every size
 * and the cached answers. Refused while it is used somewhere. Works with the
 * switch `media_writes` off too: somebody may have asked us to. Returns what to
 * tell the admin; throws MediaLibraryError.
 */
export async function removeFile(as: Admin, path: string): Promise<string> {
  const key = mediaKey(path);
  const file = key && (await env.MEDIA.head(key));
  if (!key || !file) throw new MediaLibraryError("That file isn't in the library any more.");
  const uses = await usesOf(as, key);
  if (uses.length) {
    const more = uses.length > 3 ? ` and ${uses.length - 3} more` : "";
    throw new MediaLibraryError(`It's still used: ${uses.slice(0, 3).join(", ")}${more}. Replace it there first.`);
  }
  const name = key.split("/").pop()!;
  // A photo from the Agent chat lies there and where it was used: the same name and content.
  const copies: string[] = [];
  // Only named to the admin: two clips can share a name.
  const stills: string[] = [];
  const isStill = isClip(key) ? looksLikeStillOf(name) : () => false;
  const folder = key.slice(0, -name.length);
  let cursor: string | undefined;
  do {
    const page: R2Objects = await env.MEDIA.list({ prefix: "YRC/", cursor });
    copies.push(...page.objects.filter((other) => other.key !== key && other.key.endsWith(`/${name}`) && other.etag === file.etag).map((other) => other.key));
    for (const { key: other } of page.objects) {
      const at = other.lastIndexOf("/") + 1;
      if ((other.slice(0, at) === folder || isAgentUpload(`/${other}`)) && isStill(other.slice(at))) stills.push(other);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const gone = [key];
  const left: string[] = [];
  // A clip's still shows the same people.
  const still = isClip(key) ? key.replace(/\.[^.]+$/, "-poster.jpg") : null;
  if (still && (await env.MEDIA.head(still))) ((await usesOf(as, still)).length ? left : gone).push(still);
  for (const copy of copies) (isAgentUpload(`/${copy}`) && !(await usesOf(as, copy)).length ? gone : left).push(copy);
  left.push(...stills.filter((one) => !gone.includes(one) && !left.includes(one)));

  for (const one of gone) await removeWithSizes(one);
  const also = left.length ? ` Still there: ${left.map((copy) => `/${copy}`).join(" and ")}. Remove that too if it has to go.` : "";
  if (await forgetCached(gone)) return `Removed ${name}.${also}`;
  return `Removed ${name}, but copies in Cloudflare's cache couldn't be cleared: they can show for up to 30 days, or until the site is next published.${also}`;
}

/** Clears the cached answers for these files (worker/media.ts). False when that didn't work. */
async function forgetCached(keys: string[]): Promise<boolean> {
  try {
    const { Media } = exports as unknown as { Media: { forget(keys: string[]): Promise<boolean> } };
    return await Media.forget(keys);
  } catch (error) {
    console.error("media: the cache wasn't cleared:", error instanceof Error ? error.message : error);
    return false;
  }
}
