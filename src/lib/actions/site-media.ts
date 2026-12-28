"use server";

import { revalidatePath } from "next/cache";

import { resetSiteMedia, saveSiteMedia } from "@/db/content";
import { failureOf, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { SITE_MEDIA_BY_KEY, normalizeSlotItems, type SitePage } from "@/lib/site-media";

const PAGE_PATHS: Record<SitePage, string> = {
  Home: "/",
  Events: "/events",
  Community: "/community",
  About: "/about",
  Journal: "/journal",
};

/** Replace a slot's media (validated against the slot) and refresh its page. */
export async function saveSlotMedia(key: string, items: unknown): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const slot = SITE_MEDIA_BY_KEY.get(key);
  if (!slot) return { ok: false, error: "Unknown slot." };
  const normalized = normalizeSlotItems(slot, items);
  if (!normalized) {
    return {
      ok: false,
      error:
        slot.min === slot.max
          ? `This box needs exactly ${slot.min} item${slot.min === 1 ? "" : "s"}, each with an ImageKit path starting with /.`
          : `This box needs ${slot.min}–${slot.max} items, each with an ImageKit path starting with /.`,
    };
  }
  if (await failureOf("saveSlotMedia", () => saveSiteMedia(admin, key, normalized))) {
    return { ok: false, error: "Couldn't save. Try again in a minute." };
  }
  revalidatePath(PAGE_PATHS[slot.page]);
  revalidatePath("/admin/media");
  return { ok: true, message: `Saved “${slot.label}” — the ${slot.page} page shows it now` };
}

/** Drop the override: the slot shows its built-in default again. */
export async function resetSlotMedia(key: string): Promise<ActionResult> {
  const { admin } = await requireAdmin();
  const slot = SITE_MEDIA_BY_KEY.get(key);
  if (!slot) return { ok: false, error: "Unknown slot." };
  if (await failureOf("resetSlotMedia", () => resetSiteMedia(admin, key))) {
    return { ok: false, error: "Couldn't reset. Try again in a minute." };
  }
  revalidatePath(PAGE_PATHS[slot.page]);
  revalidatePath("/admin/media");
  return { ok: true, message: `“${slot.label}” is back to its built-in default` };
}
