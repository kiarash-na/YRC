/**
 * Addresses of our photos and clips. The originals lie in a private bucket
 * (docs/system/media.md); what goes out are the sizes listed here, made by the
 * Worker (worker/media.ts, src/lib/media-store.ts):
 *
 *   /media/w828/YRC/Home/photo.jpg        828 px wide at most
 *   /media/w828-4x5/YRC/Home/photo.jpg    cropped to 4:5
 *   /media/blur/…  /media/share/…         preview, picture for shared links
 *   /media/video/YRC/Home/clip.mp4        a clip
 *
 * Every other address is a 404, so nobody can order sizes of their own.
 * Client-safe.
 */

/** The widths there are. Each photo is made once per width, so keep it short. */
export const WIDTHS = [128, 256, 384, 640, 828, 1080, 1200, 1920, 2880] as const;

/** The crops there are: width and height. The part that stays is chosen in media-store.ts. */
export const CROPS = { "4x3": [4, 3], "3x4": [3, 4], "3x2": [3, 2], "4x5": [4, 5] } as const;
export type Crop = keyof typeof CROPS;

/** What old addresses for the first picture of a clip end in. */
const CLIP_STILL = /\.[^./]+\/ik-thumbnail\.jpg$/i;

/**
 * The name in the bucket of a stored path ("/YRC/My%20run/a.jpg" →
 * "YRC/My run/a.jpg"). Null when it isn't one of ours.
 */
export function mediaKey(path: string): string | null {
  let key: string;
  try {
    key = decodeURIComponent(path.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  key = key.replace(/^\//, "").replace(CLIP_STILL, "-poster.jpg");
  if (!key.startsWith("YRC/") || key.length > 500 || /[\u0000-\u001f\\]|\/\/|\/$/.test(key)) return null;
  return key.split("/").some((part) => part === "." || part === "..") ? null : key;
}

/** How a name in the bucket is stored in the database: a slash first, spaces and the like encoded. */
export const mediaPath = (key: string): string => `/${encodeURI(key).replace(/[?#]/g, encodeURIComponent)}`;

/** Brackets too: these addresses also stand in CSS `url(…)`. */
const encoded = (key: string) =>
  encodeURIComponent(key).replaceAll("%2F", "/").replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

function address(kind: string, path: string): string {
  const key = mediaKey(path);
  return key ? `/media/${kind}/${encoded(key)}` : "";
}

export type Width = (typeof WIDTHS)[number];
/** A photo at one width. Empty when the path isn't one of ours. */
export const pictureUrl = (path: string, width: Width, crop?: Crop) => address(crop ? `w${width}-${crop}` : `w${width}`, path);
/** A tiny blurred copy, shown until the photo is there or behind it. */
export const blurUrl = (path: string) => address("blur", path);
/** 1200×630 as JPEG, for the preview of a shared link. */
export const shareUrl = (path: string) => address("share", path);
export const videoUrl = (path: string) => address("video", path);
/** A Studio design in full size: as PNG to download, as JPEG for Instagram. */
export const designUrl = (path: string, format: "png" | "jpeg") => address(`design-${format}`, path);

/**
 * `src` and `srcSet` of a photo. With `sizes` the browser picks from all
 * widths that can matter, with a plain `width` from that and its double.
 * An address elsewhere stays as it is; null for a path that can't be shown.
 */
export function imageAttributes({
  src,
  width,
  sizes,
  crop,
}: {
  src: string;
  /** Rendered width. Left out when the image fills its parent. */
  width?: number;
  sizes?: string;
  crop?: Crop;
}): { src: string; srcSet?: string } | null {
  if (/^https?:\/\//i.test(src)) return { src };
  if (!mediaKey(src)) return null;
  const at = (w: Width) => pictureUrl(src, w, crop);
  const next = (w: number) => WIDTHS.find((there) => there >= w) ?? WIDTHS[WIDTHS.length - 1];
  if (width && !sizes) return { src: at(next(width * 2)), srcSet: `${at(next(width))} 1x, ${at(next(width * 2))} 2x` };
  // The narrowest phone is 320 px wide: smaller than its share of that is never asked for.
  const shares = [...(sizes ?? "100vw").matchAll(/(\d+(?:\.\d+)?)vw/g)].map((m) => Number(m[1]));
  const least = /(^|[\s,])\d+(\.\d+)?(px|rem)\s*(,|$)/.test(sizes ?? "") || !shares.length ? 0 : (Math.min(...shares) / 100) * 640;
  return {
    src: at(1200),
    srcSet: WIDTHS.filter((w) => w >= least).map((w) => `${at(w)} ${w}w`).join(", "),
  };
}
