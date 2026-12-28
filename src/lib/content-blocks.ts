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
    return [];
  }
}
