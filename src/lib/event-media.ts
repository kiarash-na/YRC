import "server-only";

import type { EventItem, EventMedia } from "@/lib/content-shared";
import { pictureRatio } from "@/lib/media-store";

/*
 * The event page's top slideshow: the cover plus every gallery item, kept
 * to one orientation so every slide fits the frame without cropping. The
 * shapes come from the smallest size of each image (or a clip's poster).
 */

export type Orientation = "portrait" | "landscape";

export interface EventSlides {
  orientation: Orientation;
  items: EventMedia[];
}

const orientationOf = (ratio: number | null): Orientation | "square" | null =>
  ratio === null ? null : ratio < 0.95 ? "portrait" : ratio > 1.05 ? "landscape" : "square";

/**
 * Picks the orientation most of the event's media shares (ties go to the
 * cover's) and keeps only media of that shape (squares fit either). Media
 * whose shape can't be read — e.g. a clip without a poster — is left out.
 */
export function pickSlides(
  media: EventMedia[],
  ratios: (number | null)[],
): EventSlides {
  const shapes = ratios.map(orientationOf);
  const portrait = shapes.filter((s) => s === "portrait").length;
  const landscape = shapes.filter((s) => s === "landscape").length;
  const orientation: Orientation =
    portrait === landscape
      ? shapes[0] === "landscape"
        ? "landscape"
        : "portrait"
      : portrait > landscape
        ? "portrait"
        : "landscape";
  return {
    orientation,
    items: media.filter((_, i) => shapes[i] === orientation || shapes[i] === "square"),
  };
}

/** The page doesn't wait longer than this for a shape. */
const PATIENCE_MS = 4000;

async function ratioInTime(still: string): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), PATIENCE_MS);
  });
  try {
    return await Promise.race([pictureRatio(still).catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function getEventSlides(event: Pick<EventItem, "cover" | "title" | "gallery">): Promise<EventSlides> {
  const seen = new Set<string>();
  const media: EventMedia[] = [];
  for (const item of [{ src: event.cover, type: "image" as const, alt: event.title }, ...(event.gallery ?? [])]) {
    if (!item.src || seen.has(item.src)) continue;
    seen.add(item.src);
    media.push(item);
  }
  const ratios = await Promise.all(
    media.map((item) => {
      const still = item.type === "image" ? item.src : item.poster;
      return still ? ratioInTime(still) : Promise.resolve(null);
    }),
  );
  return pickSlides(media, ratios);
}
