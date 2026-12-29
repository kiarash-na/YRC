import type { EventMedia } from "@/lib/content-shared";

/**
 * Where things live in the ImageKit media library, and moving the Agent's
 * uploads there once their place is known.
 *
 * Files dropped in the Agent chat are uploaded at once, before anyone knows
 * which event (or post, or design) they're for, so they land in
 * AGENT_UPLOADS. When a confirmed change saves them, `fileUploads` moves
 * them into that thing's own folder (e.g. /YRC/Events/<slug>/) and returns
 * the new paths to save (src/lib/media-move.ts, server-only). A move that
 * fails leaves the file where it is and keeps its old path: the page works
 * either way, the library is just less tidy. Client-safe.
 */

export const MEDIA_FOLDERS = {
  /** The Agent chat's uploads, until a saved change files them. */
  agentUploads: "/YRC/Agent/Uploads",
  events: "/YRC/Events",
  journal: "/YRC/Journal",
  studio: "/YRC/Studio",
  brand: "/YRC/Brand",
} as const;

/** The folder an event's media is filed in. */
export function eventFolder(slug: string): string {
  return `${MEDIA_FOLDERS.events}/${slug.replace(/[^a-z0-9-]/gi, "-")}`;
}

/** Whether a path is a chat upload that still waits to be filed. */
export function isAgentUpload(path: unknown): path is string {
  return typeof path === "string" && path.startsWith(`${MEDIA_FOLDERS.agentUploads}/`);
}

/** Fields that may hold media paths: a cover and a gallery. */
export interface MediaFields {
  cover?: unknown;
  gallery?: unknown;
}

/** Every chat upload a cover/gallery pair refers to (videos' posters too). */
export function agentUploadsIn(fields: MediaFields): string[] {
  const gallery = Array.isArray(fields.gallery) ? (fields.gallery as EventMedia[]) : [];
  return [fields.cover, ...gallery.flatMap((m) => [m?.src, m?.poster])].filter(isAgentUpload);
}

/** The same fields with moved paths swapped in (pure). */
export function withMovedPaths<T extends MediaFields>(fields: T, moved: ReadonlyMap<string, string>): T {
  if (moved.size === 0) return fields;
  const swap = (p: unknown) => (typeof p === "string" ? (moved.get(p) ?? p) : p);
  const out: T = { ...fields };
  if (fields.cover !== undefined) out.cover = swap(fields.cover);
  if (Array.isArray(fields.gallery)) {
    out.gallery = (fields.gallery as EventMedia[]).map((m) => ({
      ...m,
      src: swap(m.src) as string,
      ...(m.poster ? { poster: swap(m.poster) as string } : {}),
    }));
  }
  return out;
}

