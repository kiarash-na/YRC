import { onlyAdmin, onlyServer, type Admin, type Server } from "./access";
import { all, batch, decode, first, NOW, sql } from "./client";
import { dbTime } from "./time";

/** Saved designs, and the one Instagram account. */

export interface DesignRow {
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
  event_slug: string | null;
}
const SELECT = `SELECT d.id, d.template, d.format, d.title, d.spec, d.image_path, d.caption, d.event_id, d.instagram_media_id, d.posted_at,
  d.created_at, e.slug AS event_slug FROM studio_designs d LEFT JOIN events e ON e.id = d.event_id`;
const asDesign = (row: Record<string, unknown>) => decode<DesignRow>(row, { json: ["spec"] });

export async function designs(as: Admin | Server, limit = 60): Promise<DesignRow[]> {
  onlyAdmin(as);
  return (await all<Record<string, unknown>>(`${SELECT} ORDER BY d.created_at DESC, d.id LIMIT ?1`, [limit])).map(asDesign);
}

export async function getDesign(as: Admin | Server, id: string): Promise<DesignRow | null> {
  onlyAdmin(as);
  const row = await first<Record<string, unknown>>(`${SELECT} WHERE d.id = ?1`, [id]);
  return row && asDesign(row);
}

export async function createDesign(
  as: Admin | Server,
  row: Pick<DesignRow, "template" | "format" | "title" | "spec" | "image_path" | "caption" | "event_id">,
  userId: string,
): Promise<DesignRow> {
  onlyAdmin(as);
  const id = crypto.randomUUID();
  await batch(
    sql(
      `INSERT INTO studio_designs (id, template, format, title, spec, image_path, caption, event_id, created_by)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, (SELECT id FROM "user" WHERE id = ?9))`,
      [id, row.template, row.format, row.title, JSON.stringify(row.spec), row.image_path, row.caption, row.event_id, as.id ?? userId],
    ),
  );
  return (await getDesign(as, id))!;
}

export async function setDesignCaption(as: Admin | Server, id: string, caption: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`UPDATE studio_designs SET caption = ?2 WHERE id = ?1`, [id, caption]));
}

export async function markDesignPosted(as: Admin | Server, id: string, mediaId: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`UPDATE studio_designs SET instagram_media_id = ?2, posted_at = ${NOW} WHERE id = ?1`, [id, mediaId]));
}

export async function deleteDesign(as: Admin | Server, id: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`DELETE FROM studio_designs WHERE id = ?1`, [id]));
}

export interface InstagramRow {
  ig_user_id: string;
  username: string;
  access_token: string;
  token_expires_at: string;
  connected_at: string;
  refreshed_at: string | null;
}

/** With the key, so never for a page. */
export async function instagramConnection(as: Server): Promise<InstagramRow | null> {
  onlyServer(as);
  return first(`SELECT ig_user_id, username, access_token, token_expires_at, connected_at, refreshed_at FROM instagram_connection WHERE id = 1`);
}

export async function saveInstagramConnection(
  as: Server,
  row: Pick<InstagramRow, "ig_user_id" | "username" | "access_token" | "token_expires_at">,
  userId: string,
): Promise<InstagramRow> {
  onlyServer(as);
  await batch(
    sql(`DELETE FROM instagram_connection`),
    sql(
      `INSERT INTO instagram_connection (ig_user_id, username, access_token, token_expires_at, connected_by)
       VALUES (?1, ?2, ?3, ?4, (SELECT id FROM "user" WHERE id = ?5))`,
      [row.ig_user_id, row.username, row.access_token, dbTime(row.token_expires_at), userId],
    ),
  );
  return (await instagramConnection(as))!;
}

export async function renewInstagramKey(as: Server, accessToken: string, expiresAt: string, now = new Date()): Promise<void> {
  onlyServer(as);
  await batch(
    sql(`UPDATE instagram_connection SET access_token = ?1, token_expires_at = ?2, refreshed_at = ?3 WHERE id = 1`, [
      accessToken,
      dbTime(expiresAt),
      dbTime(now),
    ]),
  );
}

export async function dropInstagramConnection(as: Server): Promise<void> {
  onlyServer(as);
  await batch(sql(`DELETE FROM instagram_connection`));
}
