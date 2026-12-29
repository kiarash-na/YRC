import { createRequire } from "node:module";
import { realpathSync } from "node:fs";

/** Invented photos for tests, drawn with the picture library Miniflare brings along. */
interface Sharp {
  withExif(exif: object): Sharp;
  toFormat(format: string, options?: object): Sharp;
  toBuffer(): Promise<Buffer>;
}
const near = createRequire(`${realpathSync("node_modules/miniflare")}/`);
const sharp = near("sharp") as (input: object) => Sharp;

export async function photo(width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg", colour = "#c0392b"): Promise<Uint8Array<ArrayBuffer>> {
  const picture = sharp({ create: { width, height, channels: 3, background: colour } })
    .withExif({ IFD0: { Copyright: "SECRET-NOTE" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "48/1 0/1 0/1" } })
    .toFormat(format);
  return new Uint8Array(await picture.toBuffer());
}
