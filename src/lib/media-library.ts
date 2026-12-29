import "server-only";

import { env } from "cloudflare:workers";

import { isOn } from "@/db/switches";
import { mediaKey, mediaPath } from "@/lib/media";
import { agentUploadsIn, withMovedPaths, type MediaFields } from "@/lib/media-folders";
import { isClip, prepare, removeWithSizes } from "@/lib/media-store";
import { fileKind } from "@/lib/picture-bytes";
import { MAX_IMAGE_BYTES, VIDEO_UPLOAD_LIMIT } from "@/lib/video-shrink";

/**
 * The media library: our bucket as folders, uploads into it, and moving the
 * Agent's uploads into their folders (src/lib/media-folders.ts). How files go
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

/** A name nobody has yet: "IMG 12 (1).HEIC" → "IMG-12-1_k3x9….heic", with the ending of what it really is. */
function freshName(fileName: string, ext: string): string {
  const base = fileName
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return `${base || "file"}_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}.${ext}`;
}

export interface Uploaded {
  path: string;
  name: string;
  width?: number;
  height?: number;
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
    const { width, height } = await prepare(key, kind.type);
    return { path: mediaPath(key), name, ...(width && height ? { width, height } : {}) };
  } catch (error) {
    await removeWithSizes(key).catch(() => {});
    throw new MediaLibraryError(`That file can't be used: ${error instanceof Error ? error.message : "it can't be read"}.`);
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
 * stay until `removeMoved`, so a change that isn't saved loses nothing.
 */
export async function moveFiles(paths: readonly string[], folder: string): Promise<Map<string, string>> {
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

/** Takes the old copies away once the new paths are saved. */
export async function removeMoved(moved: ReadonlyMap<string, string> | Record<string, string>): Promise<void> {
  const pairs = moved instanceof Map ? [...moved] : Object.entries(moved as Record<string, string>);
  for (const [from, to] of pairs) {
    const [old, now] = [mediaKey(from), mediaKey(to)];
    if (!old || !now || old === now) continue;
    try {
      if (await env.MEDIA.head(now)) await removeWithSizes(old);
    } catch (error) {
      console.error("media: an old copy stayed:", error instanceof Error ? error.message : error);
    }
  }
}

/**
 * Copies a change's chat uploads into `folder` and returns the fields with
 * their new paths (unchanged when nothing needed filing), plus what moved.
 * Call `removeMoved` once the change is saved.
 */
export async function fileUploads<T extends MediaFields>(
  fields: T,
  folder: string,
): Promise<{ fields: T; moved: Record<string, string> }> {
  const pending = agentUploadsIn(fields);
  if (pending.length === 0) return { fields, moved: {} };
  const moved = await moveFiles(pending, folder);
  return { fields: withMovedPaths(fields, moved), moved: Object.fromEntries(moved) };
}
