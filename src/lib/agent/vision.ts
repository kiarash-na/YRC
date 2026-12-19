import type { FilePart, ModelMessage, TextPart } from "ai";

import { parseMessage } from "@/lib/agent/attachments";

/**
 * Lets a model that can see images look at the photos an admin dropped in
 * the chat (a flyer with the details, the shots to pick a cover from). The
 * transcript keeps only the text list of paths (src/lib/agent/attachments.ts);
 * just before each model call, user messages that list images get the
 * pictures added, each after a line naming its path (so the model can tell
 * which file is which when it picks a cover). The server fetches them from
 * ImageKit, resized and converted to JPEG (HEIC from phones included), and
 * sends the bytes, so it works with every provider; a picture that can't be
 * fetched is left out with a note instead of failing the request. The
 * newest `max` pictures are sent; older ones stay text only.
 */

/** Resized for the model: Claude and Gemini read up to about 1.5k px. */
const MODEL_TRANSFORM = "tr=w-1568,h-1568,c-at_max,f-jpg,q-80";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageLoader = (url: string) => Promise<Uint8Array | null>;

/** Fetch one picture; null when it is missing, too big or slow. */
export async function fetchImage(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return bytes.byteLength > 0 && bytes.byteLength <= MAX_IMAGE_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

/** One loader per turn: each picture is fetched once, however many steps. */
export function cachedLoader(load: ImageLoader = fetchImage): ImageLoader {
  const cache = new Map<string, Promise<Uint8Array | null>>();
  return (url) => {
    let hit = cache.get(url);
    if (!hit) {
      hit = load(url);
      cache.set(url, hit);
    }
    return hit;
  };
}

/** The resized picture's URL (spaces, ? and # in a hand-typed path escaped). */
export const imageUrl = (base: string, path: string) =>
  `${base.replace(/\/+$/, "")}${path.replace(/[ ?#]/g, encodeURIComponent)}?${MODEL_TRANSFORM}`;

interface Picture {
  path: string;
  label: string;
}

function picturesOf(message: ModelMessage): Picture[] {
  const text =
    typeof message.content === "string"
      ? message.content
      : message.content
          .filter((p): p is TextPart => p.type === "text")
          .map((p) => p.text)
          .join("\n");
  return parseMessage(text).attachments.flatMap((a): Picture[] =>
    a.kind === "image"
      ? [{ path: a.path, label: `Image ${a.path}:` }]
      : a.kind === "video" && a.poster
        ? [{ path: a.poster, label: `Poster of video ${a.path}:` }]
        : [],
  );
}

export async function withImageParts(
  messages: readonly ModelMessage[],
  { endpoint, max = 12, load = fetchImage }: { endpoint: string; max?: number; load?: ImageLoader },
): Promise<ModelMessage[]> {
  const out = [...messages];
  if (!endpoint.replace(/\/+$/, "")) return out;
  let budget = max;
  for (let i = out.length - 1; i >= 0 && budget > 0; i--) {
    const message = out[i];
    if (message.role !== "user") continue;
    const pictures = picturesOf(message);
    if (pictures.length === 0) continue;
    const picked = pictures.slice(0, budget);
    budget -= picked.length;
    const loaded = await Promise.all(picked.map((p) => load(imageUrl(endpoint, p.path))));
    const parts: (TextPart | FilePart)[] = [];
    picked.forEach((picture, n) => {
      const bytes = loaded[n];
      if (bytes) {
        parts.push({ type: "text", text: picture.label });
        parts.push({ type: "file", mediaType: "image/jpeg", data: { type: "data", data: bytes } });
      } else {
        parts.push({ type: "text", text: `${picture.label} (could not be loaded, so you can't see it)` });
      }
    });
    if (pictures.length > picked.length) {
      parts.push({
        type: "text",
        text: `(${pictures.length - picked.length} more attached pictures are not shown to you; only their paths above.)`,
      });
    }
    const content = typeof message.content === "string" ? [{ type: "text" as const, text: message.content }] : message.content;
    out[i] = { ...message, content: [...content, ...parts] };
  }
  return out;
}
