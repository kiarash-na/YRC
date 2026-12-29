import { WorkerEntrypoint } from "cloudflare:workers";

import { mediaKey } from "@/lib/media";
import { clip, picture, publicSize } from "@/lib/media-store";

/**
 * /media/<size>/<path>: our photos and clips (docs/system/media.md). Answered
 * here and not by a route, because the framework marks what routes answer as
 * not to be cached.
 */

const PATH = /^\/media\/([a-z0-9-]+)\/(.+)$/;
export const isMedia = (request: Request) => new URL(request.url).pathname.startsWith("/media/");

const SAFE = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" };
/**
 * 30 days in Cloudflare's cache, which `forget` can clear, and one day in a
 * browser, which nothing can: a photo somebody wants gone has to go.
 */
const LONG = "public, max-age=86400, s-maxage=2592000";
/** The name under which `forget` finds every answer about a file. */
const tagOf = (key: string) => encodeURIComponent(key);
/** For what may soon be different: a missing file, another size in place of the right one. */
const SHORT = "public, max-age=60";

const nothing = () => new Response("Not found", { status: 404, headers: { ...SAFE, "cache-control": SHORT } });

/** Asks the cached part below. Only what matters goes along: no query, no cookies. */
export async function answerMedia(request: Request, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const headers = new Headers();
  for (const name of ["range", "if-none-match", "if-range"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const url = new URL(request.url);
  const cached = (ctx.exports as unknown as { Media: Fetcher }).Media;
  const plain = () => new Request(url.origin + url.pathname, { method: request.method, headers });
  try {
    const response = await cached.fetch(plain());
    if (response.status !== 503) return response;
  } catch (error) {
    // For up to one and a half minutes after a publish the cached part can still be the old version.
    console.log("media: made without the cache:", error instanceof Error ? error.message : error);
  }
  return answerAlone(plain());
}

async function answerAlone(request: Request): Promise<Response> {
  try {
    const response = await media(request);
    return request.method === "HEAD" ? new Response(null, response) : response;
  } catch (error) {
    console.error("media:", error);
    return new Response("Try again", { status: 503, headers: { ...SAFE, "cache-control": "no-store" } });
  }
}

/** Runs only when the cache has no answer. */
export class Media extends WorkerEntrypoint {
  async fetch(request: Request): Promise<Response> {
    return answerAlone(request);
  }

  /** Clears what the cache holds of these files. Only this entrypoint can: each has a cache of its own. */
  async forget(keys: string[]): Promise<boolean> {
    const { success } = await this.ctx.cache!.purge({ tags: keys.map(tagOf) });
    return success;
  }
}

export async function media(request: Request): Promise<Response> {
  const [, kind, path] = PATH.exec(new URL(request.url).pathname) ?? [];
  const key = path && mediaKey(path);
  if (!key) return nothing();
  if (kind === "video") return video(key, request);

  const size = publicSize(kind);
  // The full-size kinds are for what the Studio made, not for photos.
  if (!size || (kind.startsWith("design-") && !key.startsWith("YRC/Studio/"))) return nothing();
  const made = await picture(key, size);
  if (made) {
    return new Response(made.bytes as Uint8Array<ArrayBuffer>, {
      headers: { ...SAFE, "content-type": made.type, "content-length": String(made.bytes.length), "cache-control": made.exact ? LONG : SHORT, "cache-tag": tagOf(key) },
    });
  }
  // Written into the build: the real site never shows these.
  if (process.env.YRC_BUILD !== "main") {
    const { placeholder } = await import("./placeholder");
    return new Response(placeholder(key, size), { headers: { ...SAFE, "content-type": "image/svg+xml", "cache-control": "no-store" } });
  }
  return nothing();
}

/**
 * The whole clip, or the part a player asks for. In front of us the cache
 * takes the `Range` away, keeps the whole file and cuts the parts itself;
 * without the cache (locally) this does it.
 */
async function video(key: string, request: Request): Promise<Response> {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  const range = asked && (asked[1] || asked[2]) ? request.headers : undefined;
  const beyond = (size: number) => new Response(null, { status: 416, headers: { "content-range": `bytes */${size}`, "cache-control": "no-store" } });
  let file: R2ObjectBody | null;
  try {
    file = await clip(key, range);
  } catch (error) {
    const size = range && (await clip(key))?.size;
    if (!size || Number(asked?.[1]) < size) throw error;
    return beyond(size);
  }
  // A start after the end: the bucket may also answer with the whole file.
  if (file && range && Number(asked?.[1]) >= file.size) return beyond(file.size);
  if (!file) return nothing();
  const headers = new Headers({ ...SAFE, "content-type": "video/mp4", "accept-ranges": "bytes", etag: file.httpEtag, "cache-control": LONG, "cache-tag": tagOf(key) });
  if (!range || !file.range) return new Response(file.body, { headers });
  const part = file.range as { offset?: number; length?: number; suffix?: number };
  const start = part.suffix === undefined ? (part.offset ?? 0) : Math.max(0, file.size - part.suffix);
  const length = Math.min(part.suffix ?? part.length ?? file.size, file.size - start);
  headers.set("content-range", `bytes ${start}-${start + length - 1}/${file.size}`);
  headers.set("content-length", String(length));
  return new Response(file.body, { status: 206, headers });
}
