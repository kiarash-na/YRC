import "server-only";

import { env } from "cloudflare:workers";

import { lineLengthKm, parseGpx, simplifyLine, type LngLat } from "@/lib/gpx";

/*
 * GPX routes of events: the file goes to our bucket (R2, served at
 * /routes/…), the simplified track to events.route_line. Shared by the
 * admin event form (src/lib/actions/admin.ts) and the Agent (a GPX dropped
 * in the chat is stored first; create/update_event then read it back by
 * its path).
 */

export const MAX_GPX_BYTES = 4 * 1024 * 1024;
/** What a stored route is called. */
export const ROUTE_PATH_RE = /^routes\/[\w.-]+\.gpx$/i;

export interface StoredRoute {
  path: string;
  line: LngLat[];
  /** Track length, one decimal; null for a degenerate track. */
  km: number | null;
}

const kmOf = (line: LngLat[]) => Math.round(lineLengthKm(line) * 10) / 10 || null;

/** Checks, parses and stores an uploaded .gpx. */
export async function storeGpxRoute(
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
  try {
    await env.FILES.put(path, xml, { httpMetadata: { contentType: "application/gpx+xml" } });
  } catch (error) {
    console.error("route upload failed:", error);
    return { ok: false, error: "The GPX file couldn't be stored. Try again." };
  }
  return { ok: true, route: { path, line: simplifyLine(line), km: kmOf(line) } };
}

/** A stored route read back by its path; null when it's missing or unreadable. */
export async function loadGpxRoute(path: string): Promise<StoredRoute | null> {
  if (!ROUTE_PATH_RE.test(path)) return null;
  const stored = await env.FILES.get(path);
  if (!stored) return null;
  const line = parseGpx(await stored.text());
  if (line.length < 2) return null;
  return { path, line: simplifyLine(line), km: kmOf(line) };
}

/** The file itself, for /routes/<name>.gpx. A name is used once, so browsers may keep it. */
export async function routeFile(path: string): Promise<Response> {
  const stored = ROUTE_PATH_RE.test(path) ? await env.FILES.get(path) : null;
  if (!stored) return new Response("Not found", { status: 404 });
  return new Response(stored.body, {
    headers: {
      "content-type": "application/gpx+xml",
      "cache-control": "public, max-age=3600",
      "x-robots-tag": "noindex",
    },
  });
}
