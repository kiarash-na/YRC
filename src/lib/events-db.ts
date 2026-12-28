import { cache } from "react";

import { getEvent, listEvents, type EventRow, type EventSummaryRow } from "@/db/events";
import {
  formatTime,
  normalizeEventGallery,
  routeGpxUrl,
  type EventCategory,
  type EventItem,
  type EventSummary,
  type SeriesDate,
  WEEKLY_HORIZON,
} from "@/lib/content-shared";

/**
 * Events as the pages use them, read from the `events` table (src/db/events.ts).
 * Lists come without the long texts and the track; only getEventBySlug has them.
 */

function toEventItem(row: EventSummaryRow & Partial<EventRow>): EventItem {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    cover: row.cover,
    date: row.event_date,
    endDate: row.end_date ?? undefined,
    location: row.location,
    city: row.city,
    category: row.category as EventCategory,
    registrationUrl: row.registration_url ?? undefined,
    isPast: row.is_past,
    recurrence: row.recurrence === "weekly" ? "weekly" : null,
    seriesSlug: row.series_slug ?? undefined,
    startTime: row.start_time ? formatTime(row.start_time) : undefined,
    durationMinutes: row.duration_minutes ?? undefined,
    meetingPoint: row.meeting_point ?? undefined,
    finishPoint: row.finish_point ?? undefined,
    distanceKm: row.distance_km ?? undefined,
    elevationGainM: row.elevation_gain_m ?? undefined,
    routeNotes: row.route_notes ?? undefined,
    whatToBring: row.what_to_bring ?? undefined,
    coachTips: row.coach_tips ?? undefined,
    routeLine:
      Array.isArray(row.route_line) && row.route_line.length >= 2
        ? row.route_line
        : undefined,
    routeGpxUrl: row.route_gpx_path ? routeGpxUrl(row.route_gpx_path) : undefined,
    overview: row.overview?.trim() || undefined,
    gallery: normalizeEventGallery(row.gallery),
    content: row.body ?? "",
  };
}

/** Slim event list. `past` undefined = no filter. An empty list when the database doesn't answer. */
async function fetchEvents(past?: boolean): Promise<EventItem[]> {
  try {
    return (await listEvents({ past, newestFirst: past === true })).map(toEventItem);
  } catch (error) {
    console.error("Failed to load events:", error);
    return [];
  }
}

/** All events, soonest first. */
export async function getAllEvents(): Promise<EventItem[]> {
  return fetchEvents();
}

/** Events not yet marked past (DB flag, cron-maintained), soonest first. */
export async function getUpcomingEvents(): Promise<EventItem[]> {
  return fetchEvents(false);
}

/** Events marked past (DB flag), most recent first. */
export async function getPastEvents(): Promise<EventItem[]> {
  return fetchEvents(true);
}

/**
 * Full event incl. MDX body. Wrapped in React cache() so generateMetadata
 * and the page share one query per request.
 */
export const getEventBySlug = cache(async (slug: string): Promise<EventItem | undefined> => {
  try {
    const row = await getEvent({ slug });
    return row ? toEventItem(row) : undefined;
  } catch (error) {
    console.error("Failed to load an event:", error);
    return undefined;
  }
});

/**
 * The upcoming dates of a weekly series, soonest first (the DB keeps
 * WEEKLY_HORIZON of them open). Shared by every date's page in one request.
 */
export const getSeriesDates = cache(async (seriesSlug: string): Promise<SeriesDate[]> => {
  try {
    const rows = await listEvents({ series: seriesSlug, past: false, limit: WEEKLY_HORIZON });
    return rows.map((row) => ({ id: row.id, slug: row.slug, date: row.event_date }));
  } catch (error) {
    console.error("Failed to load the dates of a series:", error);
    return [];
  }
});

/**
 * Splits upcoming events into one-off events and weekly series. Each series
 * is represented by its soonest date, with all its open dates attached.
 */
export function splitWeekly(events: EventSummary[]): {
  oneOff: EventSummary[];
  weekly: (EventSummary & { dates: SeriesDate[] })[];
} {
  const oneOff: EventSummary[] = [];
  const series = new Map<string, EventSummary & { dates: SeriesDate[] }>();
  for (const event of events) {
    const key = event.recurrence === "weekly" || event.seriesSlug ? (event.seriesSlug ?? event.slug) : null;
    if (!key) {
      oneOff.push(event);
      continue;
    }
    const date = { id: event.id, slug: event.slug, date: event.date };
    const existing = series.get(key);
    if (existing) {
      if (existing.dates.length < WEEKLY_HORIZON) existing.dates.push(date);
    } else {
      series.set(key, { ...event, dates: [date] });
    }
  }
  return { oneOff, weekly: [...series.values()] };
}

export function toEventSummary(event: EventItem): EventSummary {
  const rest: Partial<EventItem> = { ...event };
  delete rest.content;
  return rest as EventSummary;
}
