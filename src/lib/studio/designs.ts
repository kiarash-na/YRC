import "server-only";

import { revalidatePath } from "next/cache";

import { SERVER } from "@/db/access";
import * as db from "@/db/studio";
import type { DesignRow } from "@/db/studio";
import { dbErrorMessage, orElse } from "@/lib/action-result";
import { isE2ERequest } from "@/lib/e2e";
import { designUrl } from "@/lib/media";
import { MEDIA_FOLDERS } from "@/lib/media-folders";
import { fileUploads, MediaLibraryError, removeMoved, uploadFile } from "@/lib/media-library";
import { SITE_URL } from "@/lib/site";
import { renderDesignPng } from "@/lib/studio/render";
import { designFileName, normalizeSpec, SpecError, type DesignSpec } from "@/lib/studio/spec";

/**
 * Saved Studio designs: the rendered PNG goes into the media library
 * (/YRC/Studio/<yyyy-mm>/) and a `studio_designs` row keeps its spec,
 * caption, event and Instagram state. Server-only; callers run
 * requireAdmin() first. In e2e test mode nothing is uploaded or written.
 */

export class DesignError extends Error {}

export interface SavedDesign {
  id: string;
  template: string;
  format: string;
  title: string;
  spec: DesignSpec | null;
  imagePath: string;
  caption: string;
  eventId: string | null;
  eventSlug: string | null;
  instagramMediaId: string | null;
  postedAt: string | null;
  createdAt: string;
}

function toDesign(row: DesignRow): SavedDesign {
  let spec: DesignSpec | null = null;
  try {
    spec = normalizeSpec(row.spec);
  } catch {
    // an old or edited spec: the saved image still stands
  }
  return {
    id: row.id,
    template: row.template,
    format: row.format,
    title: row.title,
    spec,
    imagePath: row.image_path,
    caption: row.caption,
    eventId: row.event_id,
    eventSlug: row.event_slug,
    instagramMediaId: row.instagram_media_id,
    postedAt: row.posted_at,
    createdAt: row.created_at,
  };
}

function dbFailure(what: string, error: unknown): DesignError {
  console.error(`studio: ${what}:`, error);
  return new DesignError(`${what}: ${dbErrorMessage(error)}`);
}

export function checkCaption(caption: unknown): string {
  if (caption == null) return "";
  if (typeof caption !== "string") throw new DesignError("The caption must be text.");
  const text = caption.trim();
  if (text.length > 2200) throw new DesignError("Instagram captions are at most 2,200 characters.");
  if ((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) throw new DesignError("Instagram allows at most 30 hashtags.");
  return text;
}

export async function listDesigns(limit = 60): Promise<SavedDesign[]> {
  if (await isE2ERequest()) return [];
  try {
    return (await db.designs(SERVER, limit)).map(toDesign);
  } catch (error) {
    throw dbFailure("Couldn't load the designs", error);
  }
}

export async function getDesign(id: string): Promise<SavedDesign | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || (await isE2ERequest())) return null;
  try {
    const row = await db.getDesign(SERVER, id);
    return row && toDesign(row);
  } catch (error) {
    throw dbFailure("Couldn't load the design", error);
  }
}

/** Render, upload and record one design. */
export async function saveDesign(
  input: unknown,
  { caption, eventId, userId }: { caption?: unknown; eventId?: string | null; userId: string },
): Promise<SavedDesign> {
  let spec: DesignSpec;
  try {
    spec = normalizeSpec(input);
  } catch (error) {
    if (error instanceof SpecError) throw new DesignError(error.message);
    throw error;
  }
  const text = checkCaption(caption);
  if (await isE2ERequest()) {
    return {
      id: "00000000-0000-4000-8000-00000000d351",
      template: spec.template,
      format: spec.format,
      title: spec.title,
      spec,
      imagePath: `${MEDIA_FOLDERS.studio}/e2e/${designFileName(spec)}`,
      caption: text,
      eventId: eventId ?? null,
      eventSlug: null,
      instagramMediaId: null,
      postedAt: null,
      createdAt: new Date().toISOString(),
    };
  }
  const png = await renderDesignPng(spec);
  let path: string;
  try {
    ({ path } = await uploadFile(png, designFileName(spec), `${MEDIA_FOLDERS.studio}/${new Date().toISOString().slice(0, 7)}`));
  } catch (error) {
    if (error instanceof MediaLibraryError) throw new DesignError(error.message);
    throw error;
  }
  // A photo dropped in the Agent chat moves out of the uploads folder now
  // that it's used (after the render, so the render never misses it).
  let moved = {};
  if (spec.photo) {
    const filed = await fileUploads({ cover: spec.photo }, `${MEDIA_FOLDERS.studio}/photos`);
    moved = filed.moved;
    if (typeof filed.fields.cover === "string") spec = { ...spec, photo: filed.fields.cover };
  }
  let saved: DesignRow;
  try {
    saved = await db.createDesign(
      SERVER,
      {
        template: spec.template,
        format: spec.format,
        title: spec.title.replace(/\n/g, " "),
        spec,
        image_path: path,
        caption: text,
        event_id: eventId ?? null,
      },
      userId,
    );
  } catch (error) {
    throw dbFailure(`The design was uploaded (${path}) but not recorded`, error);
  }
  await removeMoved(moved);
  revalidatePath("/admin/studio");
  return toDesign(saved);
}

export async function updateDesignCaption(id: string, caption: unknown): Promise<void> {
  const text = checkCaption(caption);
  if (await isE2ERequest()) return;
  try {
    await db.setDesignCaption(SERVER, id, text);
  } catch (error) {
    throw dbFailure("The caption wasn't saved", error);
  }
  revalidatePath("/admin/studio");
}

/** Removes the Studio record; the image stays in the media library. */
export async function deleteDesign(id: string): Promise<void> {
  if (await isE2ERequest()) return;
  try {
    await db.deleteDesign(SERVER, id);
  } catch (error) {
    throw dbFailure("The design wasn't removed", error);
  }
  revalidatePath("/admin/studio");
}

export async function markPosted(id: string, mediaId: string): Promise<void> {
  await orElse(db.markDesignPosted(SERVER, id, mediaId), undefined, "studio markPosted");
  revalidatePath("/admin/studio");
}

/** A design's image as Instagram wants it: a public JPEG URL. */
export const designJpegUrl = (imagePath: string): string => new URL(designUrl(imagePath, "jpeg"), SITE_URL).href;
