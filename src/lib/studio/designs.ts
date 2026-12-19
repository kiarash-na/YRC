import "server-only";

import { revalidatePath } from "next/cache";

import { dbErrorMessage } from "@/lib/action-result";
import { isE2ERequest } from "@/lib/e2e";
import { MEDIA_FOLDERS } from "@/lib/media-folders";
import { fileUploads, MediaLibraryError, uploadFile } from "@/lib/media-library";
import { renderDesignPng } from "@/lib/studio/render";
import { designFileName, normalizeSpec, SpecError, type DesignSpec } from "@/lib/studio/spec";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Saved Studio designs: the rendered PNG goes into the media library
 * (/YRC/Studio/<yyyy-mm>/) and a `studio_designs` row (0020) keeps its spec,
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

type Row = {
  id: string;
  template: string;
  format: string;
  title: string;
  spec: unknown;
  image_path: string;
  caption: string;
  event_id: string | null;
  instagram_media_id: string | null;
  posted_at: string | null;
  created_at: string;
  events?: { slug: string } | null;
};

const SELECT = "id, template, format, title, spec, image_path, caption, event_id, instagram_media_id, posted_at, created_at, events(slug)";

function toDesign(row: Row): SavedDesign {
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
    eventSlug: row.events?.slug ?? null,
    instagramMediaId: row.instagram_media_id,
    postedAt: row.posted_at,
    createdAt: row.created_at,
  };
}

function dbFailure(what: string, error: { code?: string; message?: string } | null): DesignError {
  console.error(`studio: ${what}:`, error?.message ?? "no row returned");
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
  const { data, error } = await createAdminClient()
    .from("studio_designs")
    .select(SELECT)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw dbFailure("Couldn't load the designs", error);
  return (data as unknown as Row[]).map(toDesign);
}

export async function getDesign(id: string): Promise<SavedDesign | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || (await isE2ERequest())) return null;
  const { data, error } = await createAdminClient().from("studio_designs").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw dbFailure("Couldn't load the design", error);
  return data ? toDesign(data as unknown as Row) : null;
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
    ({ path } = await uploadFile(png, designFileName(spec), `${MEDIA_FOLDERS.studio}/${new Date().toISOString().slice(0, 7)}`, {
      tags: ["studio", spec.template, spec.format],
    }));
  } catch (error) {
    if (error instanceof MediaLibraryError) throw new DesignError(error.message);
    throw error;
  }
  // A photo dropped in the Agent chat moves out of the uploads folder now
  // that it's used (after the render, so the render never misses it).
  if (spec.photo) {
    const { fields } = await fileUploads({ cover: spec.photo }, `${MEDIA_FOLDERS.studio}/photos`);
    if (typeof fields.cover === "string") spec = { ...spec, photo: fields.cover };
  }
  const { data, error } = await createAdminClient()
    .from("studio_designs")
    .insert({
      template: spec.template,
      format: spec.format,
      title: spec.title.replace(/\n/g, " "),
      spec,
      image_path: path,
      caption: text,
      event_id: eventId ?? null,
      created_by: userId,
    })
    .select(SELECT)
    .single();
  if (error || !data) throw dbFailure(`The design was uploaded (${path}) but not recorded`, error);
  revalidatePath("/admin/studio");
  return toDesign(data as unknown as Row);
}

export async function updateDesignCaption(id: string, caption: unknown): Promise<void> {
  const text = checkCaption(caption);
  if (await isE2ERequest()) return;
  const { error } = await createAdminClient().from("studio_designs").update({ caption: text }).eq("id", id);
  if (error) throw dbFailure("The caption wasn't saved", error);
  revalidatePath("/admin/studio");
}

/** Removes the Studio record; the image stays in the media library. */
export async function deleteDesign(id: string): Promise<void> {
  if (await isE2ERequest()) return;
  const { error } = await createAdminClient().from("studio_designs").delete().eq("id", id);
  if (error) throw dbFailure("The design wasn't removed", error);
  revalidatePath("/admin/studio");
}

export async function markPosted(id: string, mediaId: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("studio_designs")
    .update({ instagram_media_id: mediaId, posted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) console.error("studio markPosted failed:", error.message);
  revalidatePath("/admin/studio");
}

/** A design's image as Instagram wants it: a public JPEG URL. */
export function designJpegUrl(imagePath: string): string {
  const endpoint = (process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT ?? "").replace(/\/+$/, "");
  return `${endpoint}${encodeURI(imagePath)}?tr=f-jpg,q-90`;
}
