import { onlyAdmin, type Admin, type Server } from "./access";
import { all, batch, decode, first, insert, sql, update } from "./client";

/** Journal, small texts and the pictures of the pages. */

export interface PostRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  date: string;
  author: string;
  tags: string[];
  highlights: string[];
  body: string;
  status: "draft" | "published";
  event_id: string | null;
  updated_at: string;
}
const SHAPE = { json: ["tags", "highlights"] };
const COLUMNS = "id, slug, title, excerpt, cover, date, author, tags, highlights, body, status, event_id, updated_at";
const WRITABLE = ["slug", "title", "excerpt", "cover", "date", "author", "tags", "highlights", "body", "status", "event_id"];

/** Public: published posts, newest first, without their text. */
export async function publishedPosts(): Promise<Omit<PostRow, "body">[]> {
  const rows = await all<Record<string, unknown>>(
    `SELECT ${COLUMNS.replace(" body,", "")} FROM posts WHERE status = 'published' ORDER BY date DESC, created_at DESC, id`,
  );
  return rows.map((row) => decode(row, SHAPE));
}

/** Public: a draft is not found. */
export async function publishedPost(slug: string): Promise<PostRow | null> {
  const row = await first<Record<string, unknown>>(`SELECT ${COLUMNS} FROM posts WHERE slug = ?1 AND status = 'published'`, [slug]);
  return row && decode(row, SHAPE);
}

export async function allPosts(as: Admin | Server, limit = 100): Promise<PostRow[]> {
  onlyAdmin(as);
  const rows = await all<Record<string, unknown>>(`SELECT ${COLUMNS} FROM posts ORDER BY date DESC, updated_at DESC, id LIMIT ?1`, [limit]);
  return rows.map((row) => decode(row, SHAPE));
}

export async function getPost(as: Admin | Server, key: { id: string } | { slug: string }): Promise<PostRow | null> {
  onlyAdmin(as);
  const [column, value] = "id" in key ? ["id", key.id] : ["slug", key.slug];
  const row = await first<Record<string, unknown>>(`SELECT ${COLUMNS} FROM posts WHERE ${column} = ?1`, [value]);
  return row && decode(row, SHAPE);
}

export async function createPost(as: Admin | Server, row: Record<string, unknown>): Promise<PostRow> {
  onlyAdmin(as);
  const [[made]] = await batch(insert("posts", WRITABLE, row, `RETURNING ${COLUMNS}`));
  return decode(made, SHAPE);
}

export async function updatePost(as: Admin | Server, id: string, row: Record<string, unknown>): Promise<PostRow | null> {
  onlyAdmin(as);
  await batch(update("posts", WRITABLE, id, row));
  return getPost(as, { id });
}

export async function deletePost(as: Admin | Server, id: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`DELETE FROM posts WHERE id = ?1`, [id]));
}

/** Public. Rows are typed in by hand, so anything but a list counts as empty. */
export async function contentBlock<T>(key: string): Promise<T[]> {
  const row = await first<{ items: string }>(`SELECT items FROM content_blocks WHERE key = ?1`, [key]);
  const items: unknown = row && JSON.parse(row.items);
  return Array.isArray(items) ? (items as T[]) : [];
}

export interface SiteMediaRow {
  key: string;
  items: unknown;
  updated_at: string;
}

/** Public: the boxes an admin has changed. */
export async function siteMedia(): Promise<SiteMediaRow[]> {
  return (await all<Record<string, unknown>>(`SELECT key, items, updated_at FROM site_media`)).map((row) => decode(row, { json: ["items"] }));
}

export async function saveSiteMedia(as: Admin, key: string, items: unknown): Promise<void> {
  onlyAdmin(as);
  await batch(
    sql(
      `INSERT INTO site_media (key, items, updated_by) VALUES (?1, ?2, (SELECT id FROM "user" WHERE id = ?3))
       ON CONFLICT (key) DO UPDATE SET items = excluded.items, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [key, JSON.stringify(items), as.id],
    ),
  );
}

export async function resetSiteMedia(as: Admin, key: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`DELETE FROM site_media WHERE key = ?1`, [key]));
}

export interface MediaText {
  kind: "event" | "post" | "design" | "box" | "text";
  /** Its title, or the key of a box or text. */
  name: string;
  /** Its columns that can hold media paths. */
  text: string;
}

/** Everything saved that names a file of the media library (/YRC/…), to see whether one is still used. */
export async function mediaTexts(as: Admin | Server): Promise<MediaText[]> {
  onlyAdmin(as);
  return all<MediaText>(
    `SELECT * FROM (
       SELECT 'event' AS kind, title AS name, cover || ' ' || gallery || ' ' || body || ' ' || excerpt || ' ' || coalesce(overview, '') || ' ' || coalesce(route_notes, '') || ' ' || coalesce(what_to_bring, '') || ' ' || coalesce(coach_tips, '') AS text FROM events
       UNION ALL SELECT 'post', title, cover || ' ' || highlights || ' ' || body || ' ' || excerpt FROM posts
       UNION ALL SELECT 'design', CASE title WHEN '' THEN template ELSE title END, image_path || ' ' || spec FROM studio_designs
       UNION ALL SELECT 'box', key, items FROM site_media
       UNION ALL SELECT 'text', key, items FROM content_blocks
     ) WHERE instr(text, 'YRC/') > 0`,
  );
}
