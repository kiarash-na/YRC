"use client";

import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  Map,
  MapControls,
  MapMarker,
  MapRoute,
  MarkerContent,
  MarkerTooltip,
} from "@/components/ui/map";

interface EventRouteMapProps {
  /** Simplified GPX track as [lng, lat] pairs (≥ 2 points). */
  line: [number, number][];
  /** Public URL of the original .gpx for download. */
  gpxUrl?: string;
  /** Used to name the downloaded file. */
  eventSlug: string;
}

/** Start and end closer than this (degrees ≈ 50 m) → one "Start / Finish" pin. */
const LOOP_TOLERANCE = 0.0005;

/** Optional CARTO API key (set in Vercel / .env.local; see .env.example). */
const CARTO_KEY = process.env.NEXT_PUBLIC_CARTO_BASEMAPS_KEY;

/** A CARTO basemap style, with our API key when one is configured. */
function cartoStyle(name: "positron"): string {
  const url = `https://basemaps.cartocdn.com/gl/${name}-gl-style/style.json`;
  return CARTO_KEY ? `${url}?key=${encodeURIComponent(CARTO_KEY)}` : url;
}

/**
 * Event route map (mapcn / MapLibre GL on CARTO basemaps). The map software
 * and its worker come from our own origin; only the basemap loads from
 * CARTO, which processes those requests on our behalf under its Basemap
 * Terms (no server-side proxying or caching of tiles; attribution kept).
 * Works without a key; NEXT_PUBLIC_CARTO_BASEMAPS_KEY adds ours. The map
 * mounts when the box comes within ~400 px of the viewport, so CARTO is only
 * contacted by visitors who scroll toward it (/terms#cookies); until then the
 * empty box holds the space (no layout shift). Fits the whole route on load;
 * page scroll is never hijacked (cooperativeGestures: ctrl/⌘ + scroll or two
 * fingers to zoom). The light basemap is pinned so OS dark mode can't put
 * dark tiles on the light page.
 */
export function EventRouteMap({ line, gpxUrl, eventSlug }: EventRouteMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setNear(true);
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [near]);

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of line) {
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }

  const start = line[0];
  const end = line[line.length - 1];
  const isLoop =
    Math.abs(start[0] - end[0]) < LOOP_TOLERANCE &&
    Math.abs(start[1] - end[1]) < LOOP_TOLERANCE;

  return (
    <section aria-label="Route map" className="mt-12 flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <p className="text-caption font-bold tracking-[0.3em] text-yrc-accent uppercase">
          Route
        </p>
        {gpxUrl && (
          <a
            href={gpxUrl}
            download={`${eventSlug}.gpx`}
            className="inline-flex items-center gap-1.5 text-body-small font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            <Download className="size-4" aria-hidden="true" />
            Download GPX
          </a>
        )}
      </div>

      <div
        ref={boxRef}
        className="relative h-[360px] w-full overflow-hidden rounded-xl border border-border bg-muted md:h-[460px]"
      >
        {near && (
          <Map
            theme="light"
            styles={{ light: cartoStyle("positron") }}
            bounds={[
              [minLng, minLat],
              [maxLng, maxLat],
            ]}
            fitBoundsOptions={{ padding: 48 }}
            cooperativeGestures
          >
            <MapRoute
              coordinates={line}
              color="#171717"
              width={4}
              opacity={0.9}
              interactive={false}
            />

            <MapMarker longitude={start[0]} latitude={start[1]}>
              <MarkerContent>
                <span className="block size-4 rounded-full border-2 border-white bg-yrc-accent shadow-sm" />
              </MarkerContent>
              <MarkerTooltip>{isLoop ? "Start / Finish" : "Start"}</MarkerTooltip>
            </MapMarker>

            {!isLoop && (
              <MapMarker longitude={end[0]} latitude={end[1]}>
                <MarkerContent>
                  <span className="block size-4 rounded-full border-2 border-white bg-foreground shadow-sm" />
                </MarkerContent>
                <MarkerTooltip>Finish</MarkerTooltip>
              </MapMarker>
            )}

            <MapControls showFullscreen />
          </Map>
        )}
      </div>
    </section>
  );
}
