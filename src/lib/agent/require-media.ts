import "server-only";

import { ToolInputError } from "@/lib/agent/errors";
import { missingMedia } from "@/lib/agent/media-check";
import type { EventMedia } from "@/lib/content-shared";

/** Refuses cover/gallery paths that aren't in the media library (made-up or mistyped). */
export async function assertMediaExists(cover: unknown, gallery: readonly EventMedia[] = []) {
  const paths = [
    ...(typeof cover === "string" ? [cover] : []),
    ...gallery.flatMap((m) => [m.src, ...(m.poster ? [m.poster] : [])]),
  ];
  const missing = await missingMedia(paths);
  if (missing.length) {
    throw new ToolInputError(
      `Not found in the media library: ${missing.join(", ")}. Use only paths from the attached files, from get_event or from get_journal_post; never make one up.`,
    );
  }
}
