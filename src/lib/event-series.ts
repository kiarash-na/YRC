import "server-only";

import { revalidatePath } from "next/cache";

import type { Admin } from "@/db/access";
import { copyToFollowingWeeks, maintainEvents } from "@/db/events";

/*
 * Weekly series upkeep for admin writes (admin form + Agent). Each week of
 * a weekly run is its own events row (own registrations, QR token,
 * check-ins); `maintainEvents` keeps six upcoming
 * ones open (src/db/events.ts). New weeks copy the latest one, so an edit to
 * one week is carried to the weeks after it — otherwise they'd keep the old
 * content. Dates, slugs, registrations and tokens are never touched.
 */

/** Content columns shared by every week of a series. */
const SHARED_COLUMNS = [
  "title",
  "excerpt",
  "cover",
  "location",
  "city",
  "category",
  "registration_url",
  "recurrence",
  "start_time",
  "duration_minutes",
  "meeting_point",
  "finish_point",
  "distance_km",
  "elevation_gain_m",
  "route_notes",
  "what_to_bring",
  "coach_tips",
  "route_gpx_path",
  "route_line",
  "overview",
  "gallery",
  "body",
  "capacity",
] as const;

/** Whether a column is copied to the following weeks (dates, slugs and ids never are). */
export const isSharedColumn = (column: string) => (SHARED_COLUMNS as readonly string[]).includes(column);

/**
 * Copies a week's content to the upcoming weeks after it in its series:
 * every shared column (the admin form saves the whole week), or only
 * `columns` (the Agent's edit, so per-week tweaks elsewhere survive).
 * Returns the slugs it updated (already revalidated).
 */
export async function applyToFollowingWeeks(as: Admin, eventId: string, columns?: readonly string[]): Promise<string[]> {
  const copied = columns ? SHARED_COLUMNS.filter((column) => columns.includes(column)) : [...SHARED_COLUMNS];
  try {
    const slugs = (await copyToFollowingWeeks(as, eventId, copied)).map((row) => row.slug);
    for (const slug of slugs) revalidatePath(`/events/${slug}`);
    return slugs;
  } catch (error) {
    console.error("applyToFollowingWeeks failed:", error);
    return [];
  }
}

/**
 * Tops every weekly series up to six open weeks now (the hourly job does it
 * anyway) — after an event is created as weekly or made weekly.
 */
export async function openWeeklyDates(as: Admin): Promise<void> {
  try {
    await maintainEvents(as);
  } catch (error) {
    console.error("maintainEvents failed:", error);
  }
}
