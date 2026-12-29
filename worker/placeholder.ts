import type { Size } from "@/lib/media-store";

/**
 * A drawn picture in place of a photo that isn't in the bucket, so pages look
 * whole where there are no photos: locally and in tests. Not in a build of `main`.
 */
export function placeholder(key: string, size: Size): string {
  const hue = [...key].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7);
  const width = size.width;
  const height = size.height ?? Math.round((width * 2) / 3);
  const label = size.blur || width < 256 ? "" : `<text x="50%" y="50%" fill="#fff" font-family="sans-serif" font-size="${Math.round(width / 28)}" text-anchor="middle">${(key.split("/").pop() ?? "").replace(/[<>&]/g, "")}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="hsl(${hue} 35% 45%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360} 35% 22%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#a)"/>${label}</svg>`;
}
