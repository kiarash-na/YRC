import "server-only";

import { isOn } from "@/db/switches";
import { agentUploadsIn, withMovedPaths, type MediaFields } from "@/lib/media-folders";

/**
 * Server-side work in the ImageKit media library (its management and upload
 * APIs, with IMAGEKIT_PRIVATE_KEY): moving the Agent's uploads into their
 * folders and uploading files the server made (Studio designs). See
 * src/lib/media-folders.ts for the folders. Browsers upload directly with a
 * signed token instead (src/lib/actions/media.ts).
 */

const API = "https://api.imagekit.io/v1";

/** Null while the switch `imagekit_writes` is off: then nothing is moved or uploaded. */
async function authHeader(): Promise<string | null> {
  const key = process.env.IMAGEKIT_PRIVATE_KEY;
  return key && (await isOn("imagekit_writes")) ? `Basic ${Buffer.from(`${key}:`).toString("base64")}` : null;
}

/** Make sure a folder exists (ImageKit answers an error when it already does). */
async function ensureFolder(folder: string, auth: string): Promise<void> {
  const parts = folder.split("/").filter(Boolean);
  const folderName = parts.pop();
  if (!folderName) return;
  await fetch(`${API}/folder`, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({ folderName, parentFolderPath: `/${parts.join("/")}` }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

/**
 * Move files into `folder`. Returns old path → new path for each file that
 * moved; a file that couldn't be moved is left out (keep its old path).
 */
export async function moveFiles(paths: readonly string[], folder: string): Promise<Map<string, string>> {
  const moved = new Map<string, string>();
  const auth = await authHeader();
  const unique = [...new Set(paths)].filter((p) => p && !p.startsWith(`${folder}/`));
  if (!auth || unique.length === 0) return moved;
  await ensureFolder(folder, auth);
  for (const path of unique) {
    try {
      const res = await fetch(`${API}/files/move`, {
        method: "POST",
        headers: { Authorization: auth, "Content-Type": "application/json" },
        body: JSON.stringify({ sourceFilePath: path, destinationPath: `${folder}/` }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) moved.set(path, `${folder}/${path.split("/").pop()}`);
      else console.error("ImageKit move failed:", path, res.status, (await res.text()).slice(0, 200));
    } catch (error) {
      console.error("ImageKit move failed:", path, error instanceof Error ? error.message : error);
    }
  }
  return moved;
}

/**
 * File a saved change's chat uploads into `folder` and return the fields
 * with their new paths (unchanged when nothing needed filing or the moves
 * failed), plus what moved, for the tool's answer to the model.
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

export class MediaLibraryError extends Error {}
export const UPLOADS_OFF = "Uploads to the media library are switched off here.";

/**
 * Upload a file the server made (e.g. a rendered design) into `folder`.
 * Returns its path and size. Throws MediaLibraryError.
 */
export async function uploadFile(
  bytes: Uint8Array,
  fileName: string,
  folder: string,
  { tags = [] as string[] } = {},
): Promise<{ path: string; width?: number; height?: number }> {
  const auth = await authHeader();
  if (!auth) throw new MediaLibraryError(UPLOADS_OFF);
  const form = new FormData();
  form.set("file", new Blob([bytes as Uint8Array<ArrayBuffer>]), fileName);
  form.set("fileName", fileName);
  form.set("folder", folder);
  form.set("useUniqueFileName", "true");
  if (tags.length) form.set("tags", tags.join(","));
  let res: Response;
  try {
    res = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
      method: "POST",
      headers: { Authorization: auth },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new MediaLibraryError("The media library didn't answer. Try again.");
  }
  const body = (await res.json().catch(() => null)) as { filePath?: string; width?: number; height?: number; message?: string } | null;
  if (!res.ok || !body?.filePath) {
    console.error("ImageKit upload failed:", res.status, body?.message);
    throw new MediaLibraryError(`The media library refused the file${body?.message ? `: ${body.message}` : "."}`);
  }
  return { path: body.filePath, ...(body.width ? { width: body.width, height: body.height } : {}) };
}
