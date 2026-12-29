import "server-only";

import { mediaExists } from "@/lib/media-store";

/**
 * Which of these paths aren't in the media library, so a made-up cover or
 * gallery path goes back to the model instead of becoming a broken picture on
 * the page. When the library doesn't answer, everything passes.
 */
export async function missingMedia(paths: readonly string[]): Promise<string[]> {
  const unique = [...new Set(paths.filter(Boolean))];
  const there = await Promise.all(unique.map((path) => mediaExists(path).catch(() => true)));
  return unique.filter((_, i) => !there[i]);
}
