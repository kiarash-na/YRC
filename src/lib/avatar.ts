/**
 * Member photos (profiles.avatar_url) are never hot-linked: the browser
 * loads them from our own /avatar route (src/app/avatar/route.ts), which
 * fetches the image from Strava or Google, so visitors never connect to
 * those services. Only these sources are served; anything else falls back to
 * the initials. Pure and client-safe.
 */

export const AVATAR_SOURCES: readonly { host: string; pathPrefix: string }[] = [
  // Strava profile photos.
  { host: "dgalywyr863hv.cloudfront.net", pathPrefix: "/pictures/athletes/" },
  // Google account photos.
  { host: "lh3.googleusercontent.com", pathPrefix: "/a/" },
  { host: "lh3.googleusercontent.com", pathPrefix: "/a-/" },
];

/** The URL if `raw` is an https photo from an allowed source, else null. */
export function parseAvatarUrl(raw: string | null | undefined): URL | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const allowed = AVATAR_SOURCES.some(
    (source) => url.hostname === source.host && url.pathname.startsWith(source.pathPrefix),
  );
  return allowed ? url : null;
}

/**
 * The raster image type of a photo from its first bytes (JPEG, PNG, GIF,
 * WebP, AVIF), or null. /avatar serves only bytes that are one of these, with
 * this type, whatever the upstream Content-Type says (Strava sometimes sends
 * none), so it can never serve markup or SVG from our origin.
 */
export function sniffImageType(bytes: Uint8Array): string | null {
  const at = (offset: number, ...values: number[]) =>
    bytes.length >= offset + values.length && values.every((value, i) => bytes[offset + i] === value);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  // ISO-BMFF "ftyp" box with an AVIF brand.
  if (at(4, 0x66, 0x74, 0x79, 0x70) && (at(8, 0x61, 0x76, 0x69, 0x66) || at(8, 0x61, 0x76, 0x69, 0x73))) {
    return "image/avif";
  }
  return null;
}

/**
 * What an <img> should load for a stored avatar: same-origin paths as they
 * are, allowed photos through /avatar, and nothing (undefined → initials)
 * for any other host, http, Strava's placeholder ("avatar/athlete/large.png")
 * or an unparsable value.
 */
export function avatarSrc(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return parseAvatarUrl(raw) ? `/avatar?u=${encodeURIComponent(raw)}` : undefined;
}
