"use server";

import { requireAdmin } from "@/lib/admin";
import { listLibrary, MediaLibraryError, type LibraryView } from "@/lib/media-library";

export type LibraryResult = { ok: true; view: LibraryView } | { ok: false; error: string };

/** A folder of the media library for the admin's picker, or what matches a search below it. */
export async function browseLibrary(folder: string, search = ""): Promise<LibraryResult> {
  await requireAdmin();
  try {
    return { ok: true, view: await listLibrary(String(folder), String(search).slice(0, 100)) };
  } catch (error) {
    if (error instanceof MediaLibraryError) return { ok: false, error: error.message };
    console.error("media: listing failed:", error);
    return { ok: false, error: "The library didn't answer. Try again." };
  }
}
