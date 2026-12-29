import type { EventMedia } from "@/lib/content-shared";

/**
 * What the admin sees on an Agent approval card for an event change or an
 * email, built on the server before anything is written
 * (src/lib/agent/tools.ts, tools-mail.ts) and rendered by
 * src/components/admin-agent-preview.tsx. Client-safe: plain JSON, no
 * server imports.
 */

/** The event columns the Agent writes, in the order the card lists them. */
export const EVENT_FIELD_LABELS = {
  title: "Title",
  slug: "Slug (URL)",
  category: "Category",
  event_date: "Date",
  end_date: "End date",
  start_time: "Start time",
  duration_minutes: "Duration (min)",
  recurrence: "Repeats",
  location: "Location",
  city: "City",
  meeting_point: "Meeting point",
  finish_point: "Finish point",
  capacity: "Capacity",
  distance_km: "Distance (km)",
  elevation_gain_m: "Elevation gain (m)",
  registration_url: "External sign-up link",
  excerpt: "Excerpt",
  cover: "Cover image",
  overview: "Overview",
  route_notes: "Route notes",
  what_to_bring: "What to bring",
  coach_tips: "Coach tips",
  gallery: "Gallery",
  body: "Explore the details",
  route: "GPX route",
} as const;

export type EventFieldKey = keyof typeof EVENT_FIELD_LABELS;

/** An event as it will be saved (create) — every writable column. */
export interface EventDraft {
  title: string;
  slug: string;
  excerpt: string;
  cover: string;
  event_date: string;
  end_date: string | null;
  location: string;
  city: string;
  category: string;
  registration_url: string | null;
  recurrence: "weekly" | null;
  start_time: string | null;
  duration_minutes: number | null;
  meeting_point: string | null;
  finish_point: string | null;
  capacity: number | null;
  distance_km: number | null;
  elevation_gain_m: number | null;
  route_notes: string | null;
  what_to_bring: string | null;
  coach_tips: string | null;
  overview: string | null;
  gallery: EventMedia[];
  body: string;
}

export interface FieldChange {
  field: EventFieldKey;
  before: unknown;
  after: unknown;
}

/** Route part of a change: a new GPX (with its length) or removing it. */
export type RoutePreview = { action: "set"; km: number | null; points: number } | { action: "remove" };

export type ChangePreview =
  | {
      kind: "event-create";
      draft: EventDraft;
      /** "Sat 9 Jan 2027" (or a range). */
      dateLabel: string;
      route?: RoutePreview;
      /** Things worth fixing; none blocks the save. */
      issues: string[];
    }
  | {
      kind: "event-update";
      slug: string;
      title: string;
      dateLabel: string;
      cover: string;
      /** Only fields whose value really changes. */
      changes: FieldChange[];
      route?: RoutePreview;
      /** Later weeks of a weekly run that get the same content change. */
      following: string[];
      /** Issues left on the event after this change. */
      issues: string[];
    }
  | {
      kind: "event-duplicate";
      from: { title: string; slug: string; dateLabel: string };
      /** weekly: the copy starts a new weekly series (else a one-off). */
      to: { title: string; slug: string; dateLabel: string; weekly?: boolean };
    }
  | {
      kind: "event-delete";
      title: string;
      slug: string;
      dateLabel: string;
      registrations: number;
      checkIns: number;
    }
  | EmailPreview
  | JournalPreview
  | DesignPreview
  | InstagramPreview;

/** A journal post the Agent saves (src/lib/agent/tools-content.ts). */
export interface JournalPreview {
  kind: "journal";
  mode: "create" | "update";
  title: string;
  slug: string;
  status: "draft" | "published";
  /** Update: was it on the site before? */
  wasPublished?: boolean;
  excerpt: string;
  cover: string;
  date: string;
  author: string;
  tags: string[];
  /** The Markdown body (cut for the card). */
  body: string;
  bodyChars: number;
  /** Update: the fields that change. */
  changed?: string[];
  eventTitle?: string;
}

/** A Studio design the Agent saves to the media library. */
export interface DesignPreview {
  kind: "design";
  template: string;
  format: string;
  width: number;
  height: number;
  /** /admin/studio/render?spec=… — the design drawn on demand. */
  imageUrl: string;
  caption: string;
  eventTitle?: string;
}

/** A saved design the Agent posts to Instagram. */
export interface InstagramPreview {
  kind: "instagram";
  placement: "feed" | "story";
  account: string;
  title: string;
  /** ImageKit path of the saved design. */
  imagePath: string;
  width: number;
  height: number;
  caption: string;
}

/** An email the Agent will send from one of the admin mailboxes (src/lib/agent/tools-mail.ts). */
export interface EmailPreview {
  kind: "email";
  mode: "new" | "reply" | "forward";
  /** "Yas Rise <info@yasrise.run>" */
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  /** The text the admin's message adds (the quoted original isn't repeated). */
  body: string;
  /** File names attached. */
  attachments: string[];
  /** The mailbox signature added under the text, or null (none / left off). */
  signature?: string | null;
  /** Reply/forward: whose email it answers, "Lena <lena@example.com> · 12 Dec". */
  quoting?: string;
}

/** "Sat 9 Jan 2027"-style pieces, without the commas some ICU versions add. */
export function dayLabel(iso: string, { weekday = true, month = true, year = true } = {}): string {
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(date);
  return [
    weekday ? part({ weekday: "short" }) : "",
    part({ day: "numeric" }),
    month ? part({ month: "short" }) : "",
    year ? part({ year: "numeric" }) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** "Sat 9 Jan 2027", or "Sat 9 – Sun 10 Jan 2027" with an end date. */
export function eventDateLabel(date: string, endDate?: string | null): string {
  const start = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(start.getTime())) return date;
  if (!endDate || endDate === date) return dayLabel(date);
  const end = new Date(`${endDate}T12:00:00Z`);
  if (Number.isNaN(end.getTime())) return dayLabel(date);
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth();
  return `${dayLabel(date, { month: !sameMonth, year: !sameYear })} – ${dayLabel(endDate)}`;
}
