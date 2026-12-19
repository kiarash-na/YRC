import "server-only";

import { lineLengthKm, parseGpx, simplifyLine, type LngLat } from "@/lib/gpx";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * GPX routes of events (0010): the file goes to the public `event-routes`
 * Storage bucket, the simplified track to events.route_line. Shared by the
 * admin event form (src/lib/actions/admin.ts) and the Agent (a GPX dropped
 * in the chat is stored first; create/update_event then read it back by
 * its path).
 */

export const ROUTE_BUCKET = "event-routes";
export const MAX_GPX_BYTES = 4 * 1024 * 1024; // matches the bucket's file_size_limit

export interface StoredRoute {
  path: string;
  line: LngLat[];
  /** Track length, one decimal; null for a degenerate track. */
  km: number | null;
}

type AdminClient = ReturnType<typeof createAdminClient>;

const kmOf = (line: LngLat[]) => Math.round(lineLengthKm(line) * 10) / 10 || null;

/** Checks, parses and stores an uploaded .gpx. */
export async function storeGpxRoute(
  admin: AdminClient,
  file: File,
): Promise<{ ok: true; route: StoredRoute } | { ok: false; error: string }> {
  if (file.size > MAX_GPX_BYTES || !/\.gpx$/i.test(file.name)) {
    console.error("route upload rejected:", file.name, file.size);
    return { ok: false, error: "The route must be a .gpx file of at most 4 MB." };
  }
  const xml = await file.text();
  const line = parseGpx(xml);
  if (line.length < 2) {
    console.error("route upload has no track/route points:", file.name);
    return { ok: false, error: "That GPX file has no track or route points." };
  }
  const path = `routes/${crypto.randomUUID()}.gpx`;
  const { error } = await admin.storage
    .from(ROUTE_BUCKET)
    .upload(path, xml, { contentType: "application/gpx+xml", upsert: false });
  if (error) {
    console.error("route upload failed:", error.message);
    return { ok: false, error: "The GPX file couldn't be stored. Try again." };
  }
  return { ok: true, route: { path, line: simplifyLine(line), km: kmOf(line) } };
}

/** A stored route read back by its path; null when it's missing or unreadable. */
export async function loadGpxRoute(admin: AdminClient, path: string): Promise<StoredRoute | null> {
  const { data, error } = await admin.storage.from(ROUTE_BUCKET).download(path);
  if (error || !data) {
    if (error) console.error("route download failed:", path, error.message);
    return null;
  }
  const line = parseGpx(await data.text());
  if (line.length < 2) return null;
  return { path, line: simplifyLine(line), km: kmOf(line) };
}
