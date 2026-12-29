import type { FilePart, ModelMessage, TextPart } from "ai";

import { parseMessage } from "@/lib/agent/attachments";

/**
 * Lets a model that can see images look at the photos an admin dropped in
 * the chat (a flyer with the details, the shots to pick a cover from). The
 * transcript keeps only the text list of paths (src/lib/agent/attachments.ts);
 * just before each model call, user messages that list images get the
 * pictures added, each after a line naming its path (so the model can tell
 * which file is which when it picks a cover). `load` gives a picture as JPEG
 * from the media library (src/lib/agent/vision-images.ts), and we send the bytes, so it works with every provider; a picture that can't be
 * fetched is left out with a note instead of failing the request. The
 * newest `max` pictures are sent; older ones stay text only.
 */

export type ImageLoader = (path: string) => Promise<Uint8Array | null>;

/** One loader per turn: each picture is fetched once, however many steps. */
export function cachedLoader(load: ImageLoader): ImageLoader {
  const cache = new Map<string, Promise<Uint8Array | null>>();
  return (path) => {
    let hit = cache.get(path);
    if (!hit) {
      hit = load(path);
      cache.set(path, hit);
    }
    return hit;
  };
}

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
  { max = 12, load }: { max?: number; load: ImageLoader },
): Promise<ModelMessage[]> {
  const out = [...messages];
  let budget = max;
  for (let i = out.length - 1; i >= 0 && budget > 0; i--) {
    const message = out[i];
    if (message.role !== "user") continue;
    const pictures = picturesOf(message);
    if (pictures.length === 0) continue;
    const picked = pictures.slice(0, budget);
    budget -= picked.length;
    const loaded = await Promise.all(picked.map((p) => load(p.path)));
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
