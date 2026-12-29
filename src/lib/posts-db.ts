import { cache } from "react";

import { publishedPost, publishedPosts, type PostRow } from "@/db/content";
import {
  mediaTypeOf,
  type BlogPost,
  type HighlightMedia,
  type PostSummary,
} from "@/lib/content-shared";

/**
 * Journal data layer: published posts from the `posts` table.
 *
 * List queries leave the body out; only getPostBySlug fetches
 * the body. Tag helpers are pure functions over an already-fetched summaries
 * array, so a page pays for exactly one list query.
 */

function toHighlightMedia(paths: string[]): HighlightMedia[] | undefined {
  return paths.length ? paths.map((src) => ({ src, type: mediaTypeOf(src) })) : undefined;
}

function toPostItem(row: PostRow): BlogPost {
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    cover: row.cover,
    date: row.date,
    author: row.author,
    tags: row.tags,
    highlights: toHighlightMedia(row.highlights),
    content: row.body ?? "",
  };
}

function toPostSummary(post: BlogPost): PostSummary {
  const rest: Partial<BlogPost> = { ...post };
  delete rest.content;
  return rest as PostSummary;
}

/** All posts, newest first, without the body. */
export async function getPostSummaries(): Promise<PostSummary[]> {
  try {
    return (await publishedPosts()).map((row) => toPostSummary(toPostItem({ ...row, body: "" })));
  } catch (error) {
    console.error("Failed to load posts:", error);
    return [];
  }
}

/**
 * Full post incl. body. Wrapped in React cache() so generateMetadata
 * and the page share one query per request.
 */
export const getPostBySlug = cache(async (slug: string): Promise<BlogPost | undefined> => {
  try {
    const row = await publishedPost(slug);
    return row ? toPostItem(row) : undefined;
  } catch {
    return undefined;
  }
});

/** Distinct tags across the given posts, alphabetically. */
export function getAllTags(summaries: PostSummary[]): string[] {
  const tags = new Set<string>();
  for (const post of summaries) for (const tag of post.tags) tags.add(tag);
  return [...tags].sort((a, b) => a.localeCompare(b));
}

/** Posts carrying a given tag; input order (newest first) is preserved. */
export function getPostsByTag(
  summaries: PostSummary[],
  tag: string,
): PostSummary[] {
  return summaries.filter((post) => post.tags.includes(tag));
}
