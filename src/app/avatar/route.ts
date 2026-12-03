import { parseAvatarUrl, sniffImageType } from "@/lib/avatar";
import { createAdminClient } from "@/lib/supabase/admin";

/** Largest photo we pass on (Strava "large" and Google s96 photos are far smaller). */
const MAX_BYTES = 2 * 1024 * 1024;
/**
 * Upstream Content-Types we accept before looking at the bytes: any image or
 * a generic binary type. The response type always comes from the bytes
 * (sniffImageType: raster formats only, never SVG or markup).
 */
const IMAGE_OR_UNTYPED = /^(?:image\/|application\/octet-stream|binary\/octet-stream)/i;

const NOT_FOUND = () =>
  new Response("Not found", {
    status: 404,
    headers: { "cache-control": "public, max-age=300", "content-type": "text/plain; charset=utf-8" },
  });

/** Reads at most `max` bytes of a body; null when it is longer. */
async function readCapped(
  body: ReadableStream<Uint8Array>,
  max: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * GET /avatar?u=<stored avatar URL> — member photos, served from our own
 * origin so visitors never connect to Strava or Google (/terms#cookies).
 * Only URLs from AVATAR_SOURCES (src/lib/avatar.ts) that are a member's
 * current profiles.avatar_url are fetched, so this is not an open proxy.
 * The photo is passed on unchanged (no resizing; raster images only, typed
 * from their bytes) and cached for at most 24 h by the browser and the CDN.
 * Every failure is a 404, and the avatar then shows the member's initials.
 * The proxy matcher skips this path, so no session work or Set-Cookie
 * happens here.
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("u");
  const url = parseAvatarUrl(raw);
  if (!raw || !url) return NOT_FOUND();

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NOT_FOUND();
  const { count, error } = await createAdminClient()
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("avatar_url", raw);
  if (error) {
    console.error("avatar: profile lookup failed:", error.code, error.message);
    return NOT_FOUND();
  }
  if (!count) return NOT_FOUND();

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return NOT_FOUND();
  }

  // Upstream may send no Content-Type (some Strava photos): the bytes decide.
  const declared = upstream.headers.get("content-type") ?? "";
  const length = Number(upstream.headers.get("content-length") ?? 0);
  if (!upstream.ok || !upstream.body || (declared && !IMAGE_OR_UNTYPED.test(declared)) || length > MAX_BYTES) {
    await upstream.body?.cancel().catch(() => undefined);
    return NOT_FOUND();
  }

  let bytes: Uint8Array<ArrayBuffer> | null;
  try {
    bytes = await readCapped(upstream.body, MAX_BYTES);
  } catch {
    return NOT_FOUND();
  }
  const type = bytes && sniffImageType(bytes);
  if (!bytes || !type) return NOT_FOUND();

  return new Response(bytes, {
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=86400, s-maxage=86400",
      "x-content-type-options": "nosniff",
    },
  });
}
