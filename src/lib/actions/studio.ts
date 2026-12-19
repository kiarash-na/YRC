"use server";

import type { ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { disconnect, InstagramError, publishImage, type InstagramPlacement } from "@/lib/instagram";
import { deleteDesign, DesignError, designJpegUrl, getDesign, markPosted, saveDesign, updateDesignCaption } from "@/lib/studio/designs";

/**
 * Server actions behind /admin/studio (src/components/admin-studio.tsx):
 * save a design (render → media library → studio_designs), edit its
 * caption, remove it, post it to Instagram, disconnect Instagram.
 */

function failure(error: unknown, what: string): ActionResult {
  if (error instanceof DesignError || error instanceof InstagramError) return { ok: false, error: error.message };
  console.error(`${what}:`, error);
  return { ok: false, error: `${what} didn't work. Try again.` };
}

const UUID = /^[0-9a-f-]{36}$/i;

export async function saveDesignAction(specJson: string, caption: string, eventId: string | null): Promise<ActionResult> {
  const { user } = await requireAdmin();
  try {
    if (eventId && !UUID.test(eventId)) throw new DesignError("Pick an event from the list.");
    const design = await saveDesign(JSON.parse(specJson) as unknown, { caption, eventId, userId: user.id });
    return { ok: true, message: "Saved to the media library", redirectTo: `/admin/studio#design-${design.id}` };
  } catch (error) {
    if (error instanceof SyntaxError) return { ok: false, error: "The design couldn't be read." };
    return failure(error, "Saving the design");
  }
}

export async function updateCaptionAction(id: string, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    if (!UUID.test(id)) throw new DesignError("That design doesn't exist.");
    await updateDesignCaption(id, formData.get("caption")?.toString() ?? "");
    return { ok: true, message: "Caption saved" };
  } catch (error) {
    return failure(error, "Saving the caption");
  }
}

export async function deleteDesignAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    if (!UUID.test(id)) throw new DesignError("That design doesn't exist.");
    await deleteDesign(id);
    return { ok: true, message: "Removed from the Studio (the image stays in the media library)" };
  } catch (error) {
    return failure(error, "Removing the design");
  }
}

export async function publishDesignAction(id: string, placement: InstagramPlacement): Promise<ActionResult> {
  await requireAdmin();
  try {
    const design = UUID.test(id) ? await getDesign(id) : null;
    if (!design) throw new DesignError("That design doesn't exist.");
    if (placement === "feed" && design.format === "story") {
      throw new DesignError("Story-format designs can only go out as a story (the feed takes 4:5 to 1.91:1).");
    }
    const posted = await publishImage({ imageUrl: designJpegUrl(design.imagePath), caption: design.caption, placement });
    await markPosted(design.id, posted.mediaId);
    return { ok: true, message: `Posted to @${posted.username}${placement === "story" ? " as a story" : ""}` };
  } catch (error) {
    return failure(error, "Posting to Instagram");
  }
}

export async function disconnectInstagramAction(): Promise<ActionResult> {
  await requireAdmin();
  try {
    await disconnect();
    return { ok: true, message: "Instagram disconnected", redirectTo: "/admin/studio" };
  } catch (error) {
    return failure(error, "Disconnecting Instagram");
  }
}
