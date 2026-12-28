import { unstable_noStore } from "next/cache";

import { contentBlock } from "@/db/content";

/**
 * Content blocks — small admin-editable JSON lists keyed by string
 * (e.g. "events.course_details", "events.faqs") in the `content_blocks`
 * table. Public.
 */

/** Items of one content block; [] when the key is missing or the read fails. */
export async function getContentBlock<T>(key: string): Promise<T[]> {
  try {
    return await contentBlock<T>(key);
  } catch (error) {
    console.error(`Failed to load content block "${key}":`, error);
    // Or the page without it would stay in the page cache. Throwing instead
    // would cache an error for whoever comes through a link.
    unstable_noStore();
    return [];
  }
}
