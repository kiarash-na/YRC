/**
 * Takes out of an MP4 or MOV what it says besides picture and sound: phones
 * write the place and time of the recording into it, action cameras a whole
 * GPS track.
 *
 * Nothing moves: these parts are overwritten with zeros where they are, so the
 * file keeps its length and every address inside it. Only the table of
 * contents ("moov") is read into memory. Pure, unit-tested.
 */

/** Bytes to overwrite: with zeros up to `end`, or with `bytes`. */
export interface Patch {
  start: number;
  end: number;
  bytes?: Uint8Array;
}

export class ClipError extends Error {}

/** Reads `length` bytes from `start` (fewer at the end of the file). */
export type ReadBytes = (start: number, length: number) => Promise<Uint8Array>;

const MAX_CONTENTS = 32 * 1024 * 1024;
const FREE = new TextEncoder().encode("free");
/** Boxes at the top that belong to picture and sound. */
const TOP = ["ftyp", "moov", "mdat", "moof", "mfra", "sidx", "styp", "pdin"];

interface Box {
  type: string;
  start: number;
  /** Where its content begins. */
  body: number;
  end: number;
}

function boxAt(bytes: Uint8Array, at: number, base: number, limit: number): Box {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (at + 8 > bytes.length) throw new ClipError("the file is cut off");
  let size = data.getUint32(at);
  let header = 8;
  if (size === 1) {
    if (at + 16 > bytes.length) throw new ClipError("the file is cut off");
    size = Number(data.getBigUint64(at + 8));
    header = 16;
  }
  const start = base + at;
  const end = size === 0 ? limit : start + size;
  if ((size !== 0 && size < header) || end > limit) throw new ClipError("the file is damaged");
  return { type: String.fromCharCode(...bytes.subarray(at + 4, at + 8)), start, body: start + header, end };
}

/** Turns a box into an empty "free" box of the same length. */
const blank = (box: Box): Patch[] => [
  { start: box.start + 4, end: box.start + 8, bytes: FREE },
  { start: box.body, end: box.end },
];

export interface ClipCheck {
  patches: Patch[];
  /** e.g. "avc1" (H.264, plays everywhere) or "hvc1". */
  codec: string;
}

/** What has to be overwritten in a clip of `size` bytes. Throws ClipError when it isn't a clip we can clean. */
export async function checkClip(read: ReadBytes, size: number): Promise<ClipCheck> {
  const patches: Patch[] = [];
  let contents: { box: Box; bytes: Uint8Array } | null = null;
  let inPieces = false;
  for (let at = 0, count = 0; at < size; count++) {
    if (count > 10_000) throw new ClipError("the file is damaged");
    const head = await read(at, 16);
    if (size - at < 8) {
      patches.push({ start: at, end: size });
      break;
    }
    const box = boxAt(head, 0, at, size);
    if (box.type === "moov") {
      if (contents || box.end - box.start > MAX_CONTENTS) throw new ClipError("the file is damaged");
      contents = { box, bytes: await read(box.start, box.end - box.start) };
    } else if (box.type === "moof") inPieces = true;
    else if (!TOP.includes(box.type)) patches.push(...blank(box));
    at = box.end;
  }
  if (!contents) throw new ClipError("there's no video in it");

  const { bytes, box: moov } = contents;
  const children = (parent: Box): Box[] => {
    const out: Box[] = [];
    // Old files end a list with four zero bytes.
    for (let at = parent.body; at + 8 <= parent.end; at = out[out.length - 1].end) {
      out.push(boxAt(bytes, at - moov.start, moov.start, parent.end));
    }
    return out;
  };
  const inside = (parent: Box | undefined, ...path: string[]): Box | undefined =>
    path.reduce<Box | undefined>((box, type) => box && children(box).find((child) => child.type === type), parent);
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at - moov.start, at - moov.start + 4));
  const u32 = (at: number) => {
    if (at + 4 > moov.end) throw new ClipError("the file is damaged");
    return data.getUint32(at - moov.start);
  };

  /** Where the content of a track lies in the file. */
  const samples = (track: Box): Patch[] => {
    const table = inside(track, "mdia", "minf", "stbl");
    const parts = table ? children(table) : [];
    const part = (type: string) => parts.find((box) => box.type === type);
    const [sizes, groups, short, long] = [part("stsz"), part("stsc"), part("stco"), part("co64")];
    const chunks = short ?? long;
    if (!sizes || !groups || !chunks) {
      if (part("stz2")) throw new ClipError("it holds data we can't read");
      return [];
    }
    const same = u32(sizes.body + 4);
    const total = u32(sizes.body + 8);
    const groupCount = u32(groups.body + 4);
    const chunkCount = u32(chunks.body + 4);
    const out: Patch[] = [];
    let sample = 0;
    let group = 0;
    for (let chunk = 1; chunk <= chunkCount && sample < total; chunk++) {
      while (group + 1 < groupCount && u32(groups.body + 8 + (group + 1) * 12) <= chunk) group++;
      const perChunk = u32(groups.body + 8 + group * 12 + 4);
      const at = chunks.body + 8 + (chunk - 1) * (long ? 8 : 4);
      const start = long ? u32(at) * 2 ** 32 + u32(at + 4) : u32(at);
      let length = 0;
      for (let i = 0; i < perChunk && sample < total; i++, sample++) length += same || u32(sizes.body + 12 + sample * 4);
      if (start + length > size) throw new ClipError("the file is damaged");
      if (length) out.push({ start, end: start + length });
    }
    return out;
  };

  /** When it was recorded: two times at the start of these boxes, longer ones in version 1. */
  const times = (box: Box | undefined): Patch[] => {
    if (!box || box.body + 4 >= box.end) return [];
    const long = bytes[box.body - moov.start] === 1;
    return [{ start: box.body + 4, end: Math.min(box.end, box.body + 4 + (long ? 16 : 8)) }];
  };

  let codec = "";
  patches.push(...times(inside(moov, "mvhd")));
  for (const child of children(moov)) {
    if (["udta", "meta", "uuid"].includes(child.type)) patches.push(...blank(child));
    if (child.type !== "trak") continue;
    const handler = inside(child, "mdia", "hdlr");
    const kind = handler ? text(handler.body + 8) : "";
    if (kind === "vide" || kind === "soun") {
      patches.push(...times(inside(child, "tkhd")), ...times(inside(child, "mdia", "mdhd")));
      for (const part of children(child)) if (["udta", "meta", "uuid"].includes(part.type)) patches.push(...blank(part));
      const entries = inside(child, "mdia", "minf", "stbl", "stsd");
      if (kind === "vide" && !codec && entries) codec = text(entries.body + 12);
    } else {
      // Its content first: afterwards nothing says where that was.
      if (inPieces) throw new ClipError("it holds data we can't read");
      patches.push(...samples(child), ...blank(child));
    }
  }
  if (!codec) throw new ClipError("there's no video in it");
  return { patches, codec };
}

/** Overwrites those bytes in a file that streams through. */
export function patched(patches: readonly Patch[]): TransformStream<Uint8Array, Uint8Array> {
  const sorted = [...patches].filter((patch) => patch.end > patch.start).sort((a, b) => a.start - b.start);
  let position = 0;
  let first = 0;
  return new TransformStream({
    transform(chunk, controller) {
      const from = position;
      const to = position + chunk.length;
      position = to;
      while (first < sorted.length && sorted[first].end <= from) first++;
      let out = chunk;
      for (let i = first; i < sorted.length && sorted[i].start < to; i++) {
        const { start, end, bytes } = sorted[i];
        if (end <= from) continue;
        if (out === chunk) out = chunk.slice();
        const [a, b] = [Math.max(start, from), Math.min(end, to)];
        if (bytes) out.set(bytes.subarray(a - start, b - start), a - from);
        else out.fill(0, a - from, b - from);
      }
      controller.enqueue(out);
    },
  });
}
