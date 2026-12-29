/**
 * What a file really is, how large a picture is and what it carries, read
 * from its bytes. No file name is believed. Pure, unit-tested.
 */

const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export type FileKind = { type: "image" | "video"; ext: string; mime: string };

const HEIC = ["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"];
/** The files we take, from the first 32 bytes; null for everything else (SVG and AVIF too). */
export function fileKind(head: Uint8Array): FileKind | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { type: "image", ext: "jpg", mime: "image/jpeg" };
  if (ascii(head, 0, 8) === "\x89PNG\r\n\x1a\n") return { type: "image", ext: "png", mime: "image/png" };
  if (/^GIF8[79]a/.test(ascii(head, 0, 6))) return { type: "image", ext: "gif", mime: "image/gif" };
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP") return { type: "image", ext: "webp", mime: "image/webp" };
  const box = ascii(head, 4, 4);
  if (box === "ftyp") {
    const brand = ascii(head, 8, 4);
    if (HEIC.includes(brand)) return { type: "image", ext: "heic", mime: "image/heic" };
    if (brand === "avif" || brand === "avis") return null;
    return brand === "qt  " ? { type: "video", ext: "mov", mime: "video/quicktime" } : { type: "video", ext: "mp4", mime: "video/mp4" };
  }
  // Old QuickTime files start without a type.
  if (["moov", "mdat", "wide", "free", "skip"].includes(box)) return { type: "video", ext: "mov", mime: "video/quicktime" };
  return null;
}

/** Width and height from the header of a WebP, JPEG or PNG (all we make ourselves), else null. */
export function pictureSize(bytes: Uint8Array): { width: number; height: number } | null {
  const size = (width: number, height: number) => (width && height ? { width, height } : null);
  const data = view(bytes);
  if (bytes.length >= 24 && ascii(bytes, 0, 4) === "\x89PNG") return size(data.getUint32(16), data.getUint32(20));
  if (bytes.length >= 30 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    const chunk = ascii(bytes, 12, 4);
    if (chunk === "VP8 ") return size(data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff);
    if (chunk === "VP8L") {
      const bits = data.getUint32(21, true);
      return size((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    const three = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
    return chunk === "VP8X" ? size(three(24) + 1, three(27) + 1) : null;
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let i = 2; i + 9 <= bytes.length; ) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    // Start of frame, whichever kind.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return size(data.getUint16(i + 7), data.getUint16(i + 5));
    i += 2 + data.getUint16(i + 2);
  }
  return null;
}

function joined(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * A finished WebP, JPEG or PNG without what it says about itself: place,
 * camera, author, content credentials. Colour profiles stay.
 */
export function withoutMetadata(bytes: Uint8Array): Uint8Array {
  const data = view(bytes);
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    const kept: Uint8Array[] = [];
    for (let at = 12; at + 8 <= bytes.length; ) {
      const end = at + 8 + data.getUint32(at + 4, true);
      const next = Math.min(end + (end % 2), bytes.length);
      const name = ascii(bytes, at, 4);
      if (["VP8 ", "VP8L", "ALPH", "ICCP", "ANIM", "ANMF"].includes(name)) kept.push(bytes.subarray(at, next));
      if (name === "VP8X") {
        const chunk = bytes.slice(at, next);
        chunk[8] &= ~0b1100; // no EXIF, no XMP
        kept.push(chunk);
      }
      at = next;
    }
    const out = joined([bytes.slice(0, 12), ...kept]);
    view(out).setUint32(4, out.length - 8, true);
    return out;
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const kept = [bytes.subarray(0, 2)];
    let at = 2;
    while (at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
      const marker = bytes[at + 1];
      const next = at + 2 + data.getUint16(at + 2);
      const colours = (marker === 0xe2 && ascii(bytes, at + 4, 11) === "ICC_PROFILE") || marker === 0xee;
      const says = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
      if (!says || colours) kept.push(bytes.subarray(at, next));
      at = next;
    }
    return joined([...kept, bytes.subarray(at)]);
  }
  if (ascii(bytes, 0, 4) === "\x89PNG") {
    const kept = [bytes.subarray(0, 8)];
    for (let at = 8; at + 12 <= bytes.length; ) {
      const next = at + 12 + data.getUint32(at);
      if (!["eXIf", "tEXt", "iTXt", "zTXt", "caBX", "tIME"].includes(ascii(bytes, at + 4, 4))) kept.push(bytes.subarray(at, next));
      at = next;
    }
    return joined(kept);
  }
  return bytes;
}
