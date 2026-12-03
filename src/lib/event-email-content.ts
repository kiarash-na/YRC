import { escapeEmailText, renderTransactionalHtml } from "@/lib/newsletter-template";
import { realEmail, type Participant, type RegistrationStatus } from "@/lib/participants";

/*
 * Event emails: the pure half. Berlin date math, who gets an email, input
 * validation and the email texts. The sender (src/lib/event-emails.ts,
 * server-only) loads the rows and talks to Resend; the admin UI imports the
 * audience list and limits from here. No server imports — client-safe.
 *
 * Bodies are written in the newsletter's plain-text format (blank line =
 * paragraph, **bold**, [text](https://…), "- " lists, "# " heading) and
 * rendered into the branded frame by renderTransactionalHtml().
 */

// ---------------------------------------------------------------------------
// Audiences, kinds, limits
// ---------------------------------------------------------------------------

/** Who an admin message goes to. `all` = confirmed + waitlist. */
export const EVENT_MESSAGE_AUDIENCES = ["confirmed", "waitlisted", "all", "checked_in"] as const;
export type EventMessageAudience = (typeof EVENT_MESSAGE_AUDIENCES)[number];

export const AUDIENCE_LABELS: Record<EventMessageAudience, string> = {
  confirmed: "Confirmed",
  waitlisted: "Waitlist",
  all: "Confirmed + waitlist",
  checked_in: "Checked in",
};

export function isEventMessageAudience(value: unknown): value is EventMessageAudience {
  return typeof value === "string" && (EVENT_MESSAGE_AUDIENCES as readonly string[]).includes(value);
}

/** event_messages.kind */
export type EventMessageKind = "reminder" | "message" | "waitlist_promoted";

export const SUBJECT_MAX = 150;
export const BODY_MAX = 5000;
/** Resend's batch API takes at most 100 emails per call. */
export const BATCH_SIZE = 100;

/** One row of the event_messages log, as the admin history shows it. */
export interface EventMessageLogEntry {
  id: string;
  kind: EventMessageKind;
  subject: string;
  /** confirmed | waitlisted | all | checked_in | promoted */
  audience: string | null;
  recipients: number;
  createdAt: string;
  /** The admin's name; null = sent automatically (daily job, waitlist). */
  sentBy: string | null;
}

/** Sender details the admin UI shows before sending. */
export interface EventEmailSettings {
  /** RESEND_API_KEY is set on the server. */
  configured: boolean;
  from: string;
  /** Where replies go; null = back to `from`. */
  replyTo: string | null;
}

// ---------------------------------------------------------------------------
// Berlin calendar dates
// ---------------------------------------------------------------------------

const berlinDateParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's date in Berlin ("YYYY-MM-DD"), whatever the server's time zone. */
export function berlinToday(now: Date = new Date()): string {
  const parts: Record<string, string> = {};
  for (const part of berlinDateParts.formatToParts(now)) parts[part.type] = part.value;
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Calendar arithmetic on "YYYY-MM-DD" (no time zone involved). */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Tomorrow in Berlin — the day the daily reminder job writes about. */
export function berlinTomorrow(now: Date = new Date()): string {
  return addDays(berlinToday(now), 1);
}

/** Is the event over (Berlin day)? Mirrors event_is_over() in 0014. */
export function isEventOver(
  event: { is_past: boolean; event_date: string; end_date: string | null },
  now: Date = new Date(),
): boolean {
  return event.is_past || berlinToday(now) > (event.end_date ?? event.event_date);
}

// ---------------------------------------------------------------------------
// Recipients
// ---------------------------------------------------------------------------

export interface AudienceRegistration {
  profile_id: string;
  /** Missing on rows read before 0014 — treated as confirmed. */
  status?: RegistrationStatus | null;
}

/** Profile ids in an audience, each once, in the order given. */
export function selectAudience(
  audience: EventMessageAudience,
  registrations: readonly AudienceRegistration[],
  checkedInProfileIds: readonly string[],
): string[] {
  const ids =
    audience === "checked_in"
      ? checkedInProfileIds
      : registrations
          .filter((r) => {
            const status = r.status ?? "confirmed";
            return audience === "all" || status === audience;
          })
          .map((r) => r.profile_id);
  return [...new Set(ids)];
}

export interface AudienceCount {
  /** Members in the group. */
  total: number;
  /** …of whom have a real email (Strava sign-ins have none). */
  reachable: number;
}
export type AudienceCounts = Record<EventMessageAudience, AudienceCount>;

/** Group sizes for the admin's audience picker, from the participant list. */
export function audienceCounts(
  participants: readonly Pick<Participant, "registrationStatus" | "checkedInAt" | "email">[],
): AudienceCounts {
  const counts = Object.fromEntries(
    EVENT_MESSAGE_AUDIENCES.map((a) => [a, { total: 0, reachable: 0 }]),
  ) as AudienceCounts;
  for (const p of participants) {
    const groups: EventMessageAudience[] = [];
    if (p.registrationStatus === "confirmed") groups.push("confirmed", "all");
    if (p.registrationStatus === "waitlisted") groups.push("waitlisted", "all");
    if (p.checkedInAt) groups.push("checked_in");
    for (const group of groups) {
      counts[group].total += 1;
      if (realEmail(p.email)) counts[group].reachable += 1;
    }
  }
  return counts;
}

/**
 * Split rows (one per member) into those we can email and those we can't:
 * no auth email, or a Strava placeholder (never emailed). Each profile once.
 */
export function splitByEmail<T extends { profile_id: string }>(
  rows: readonly T[],
  emails: ReadonlyMap<string, string | null>,
): { reachable: (T & { email: string })[]; unreachable: T[] } {
  const reachable: (T & { email: string })[] = [];
  const unreachable: T[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.profile_id)) continue;
    seen.add(row.profile_id);
    const email = realEmail(emails.get(row.profile_id));
    if (email) reachable.push({ ...row, email });
    else unreachable.push(row);
  }
  return { reachable, unreachable };
}

export function chunk<T>(items: readonly T[], size: number = BATCH_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// ---------------------------------------------------------------------------
// Admin message input
// ---------------------------------------------------------------------------

export interface EventMessageInput {
  subject: string;
  body: string;
  audience: EventMessageAudience;
}

/** Server-side check of the "Email participants" form (also used by the sender). */
export function validateEventMessage(input: {
  subject?: unknown;
  body?: unknown;
  audience?: unknown;
}): { ok: true; value: EventMessageInput } | { ok: false; error: string } {
  const subject = typeof input.subject === "string" ? input.subject.replace(/\s+/g, " ").trim() : "";
  const body = typeof input.body === "string" ? input.body.replace(/\r\n?/g, "\n").trim() : "";
  if (!isEventMessageAudience(input.audience)) return { ok: false, error: "Choose who gets the email." };
  if (!subject) return { ok: false, error: "Add a subject." };
  if (subject.length > SUBJECT_MAX) {
    return { ok: false, error: `Keep the subject to ${SUBJECT_MAX} characters or fewer.` };
  }
  if (!body) return { ok: false, error: "Write a message." };
  if (body.length > BODY_MAX) {
    return { ok: false, error: `Keep the message to ${BODY_MAX} characters or fewer.` };
  }
  return { ok: true, value: { subject, body, audience: input.audience } };
}

// ---------------------------------------------------------------------------
// Email content
// ---------------------------------------------------------------------------

/** The event fields the emails use (one events row). */
export interface EmailEvent {
  id: string;
  slug: string;
  title: string;
  event_date: string;
  end_date: string | null;
  /** "08:00:00" — Berlin wall clock. */
  start_time: string | null;
  duration_minutes: number | null;
  meeting_point: string | null;
  location: string;
  city: string;
  what_to_bring: string | null;
  route_gpx_path: string | null;
  is_past: boolean;
}

export const EMAIL_EVENT_COLUMNS =
  "id, slug, title, event_date, end_date, start_time, duration_minutes, meeting_point, location, city, what_to_bring, route_gpx_path, is_past";

export interface EmailContent {
  subject: string;
  /** Plain-text format, see the file header. */
  text: string;
  /** Inbox preview line. */
  previewText: string;
}

export interface EmailLinks {
  /** Public origin, no trailing slash (SITE_URL). */
  siteUrl: string;
  /** Public GPX file URL when the event has a route. */
  routeUrl?: string | null;
}

const longDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-12-05" → "Saturday, 5 December 2026" */
export function formatEmailDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return longDate.format(new Date(Date.UTC(y, m - 1, d)));
}

/** "Saturday, 5 December 2026 · 08:00 (Berlin time)" (multi-day: a range). */
export function formatEventWhen(event: Pick<EmailEvent, "event_date" | "end_date" | "start_time">): string {
  const days =
    event.end_date && event.end_date !== event.event_date
      ? `${formatEmailDate(event.event_date)} – ${formatEmailDate(event.end_date)}`
      : formatEmailDate(event.event_date);
  return event.start_time ? `${days} · ${event.start_time.slice(0, 5)} (Berlin time)` : days;
}

/** 90 → "1 h 30 min" · 60 → "1 h" · 45 → "45 min" */
function humanizeMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

/** Text that sits inside [link text] or **bold** without breaking it. */
function inlineText(text: string): string {
  return text.replace(/\[/g, "(").replace(/\]/g, ")").replace(/\*\*/g, "*").trim();
}

/** A URL the renderer's [text](url) pattern can't cut short. */
function safeUrl(url: string): string {
  return url
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\*/g, "%2A")
    .replace(/\s/g, "%20");
}

function mapsUrl(query: string): string {
  return safeUrl(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`);
}

/**
 * The meeting point as map links, one per line (several meets possible) —
 * same rules as the event page: a pasted maps URL is linked as is, a bare
 * place name gets the event city.
 */
export function placeLinks(value: string, city: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((place) => {
      if (/^https?:\/\/\S+$/i.test(place)) return `[Open map · ${inlineText(city)}](${safeUrl(place)})`;
      const standalone = place.includes(",") || place.toLowerCase().includes(city.toLowerCase());
      const label = standalone ? place : `${place} · ${city}`;
      return `[${inlineText(label)}](${mapsUrl(standalone ? place : `${place}, ${city}`)})`;
    });
}

/** First name for "Hi …," — stripped of formatting characters. */
export function greetingName(firstName: string | null | undefined): string {
  return (firstName ?? "").replace(/[[\]()*_#<>`\\]/g, "").trim().slice(0, 40) || "there";
}

function eventPage(event: Pick<EmailEvent, "slug">, siteUrl: string) {
  const page = `${siteUrl.replace(/\/+$/, "")}/events/${encodeURIComponent(event.slug)}`;
  return { page, calendar: `${page}/calendar.ics` };
}

/** **When** / **Duration** / **Meeting point** lines. */
function detailsBlock(event: EmailEvent): string {
  const lines = [`**When:** ${formatEventWhen(event)}`];
  if (event.duration_minutes) lines.push(`**Duration:** about ${humanizeMinutes(event.duration_minutes)}`);
  const places = placeLinks(event.meeting_point || event.location, event.city);
  if (places.length === 1) lines.push(`**Meeting point:** ${places[0]}`);
  else if (places.length > 1) lines.push("**Meeting points:**", ...places);
  return lines.join("\n");
}

/** "Bring X\nBring Y" → a list; one line stays a sentence. */
function whatToBring(value: string): string {
  const items = value
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
  return items.length > 1 ? items.map((item) => `- ${item}`).join("\n") : (items[0] ?? "");
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const UNREGISTER_NOTE =
  "Can't make it after all? Please unregister on the event page so the next person on the waitlist gets your spot.";

/** "You're in" — a waitlisted member got a confirmed spot. */
export function buildPromotionEmail(
  event: EmailEvent,
  firstName: string | null,
  links: EmailLinks,
): EmailContent {
  const { page, calendar } = eventPage(event, links.siteUrl);
  const title = inlineText(event.title);
  return {
    subject: clip(`You're in: ${event.title}`, 200),
    previewText: `A spot opened up. You now have a confirmed spot for ${event.title}.`,
    text: [
      `Hi ${greetingName(firstName)},`,
      `Good news: a spot opened up and you're off the waitlist. You now have a **confirmed spot** for **${title}**.`,
      detailsBlock(event),
      `[View the event](${page}) · [Add it to your calendar](${calendar})`,
      UNREGISTER_NOTE,
      "See you there,\nYas Rise Community",
    ].join("\n\n"),
  };
}

const shortDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/**
 * The reminder for a confirmed member. Worded for the day it goes out
 * (`today` = Berlin date of sending): the daily job sends it the day
 * before ("Tomorrow: …"); an admin's "Send reminder now" may go out
 * earlier ("Reminder: … on Sat, 5 Dec") or on the day ("Today: …").
 */
export function buildReminderEmail(
  event: EmailEvent,
  firstName: string | null,
  links: EmailLinks,
  today: string = berlinToday(),
): EmailContent {
  const { page, calendar } = eventPage(event, links.siteUrl);
  const title = inlineText(event.title);
  const time = event.start_time ? ` at ${event.start_time.slice(0, 5)}` : "";
  const when =
    event.event_date <= today ? "today" : event.event_date === addDays(today, 1) ? "tomorrow" : null;
  const [y, m, d] = event.event_date.split("-").map(Number);
  const subject = when
    ? `${when === "today" ? "Today" : "Tomorrow"}: ${event.title}${time}`
    : `Reminder: ${event.title} on ${shortDate.format(new Date(Date.UTC(y, m - 1, d)))}${time}`;
  const blocks = [
    `Hi ${greetingName(firstName)},`,
    `A quick reminder: **${title}** is ${when ?? `coming up on ${formatEmailDate(event.event_date)}`} and your spot is confirmed. We're looking forward to running with you!`,
    detailsBlock(event),
  ];
  if (event.what_to_bring?.trim()) blocks.push("# What to bring", whatToBring(event.what_to_bring));
  if (links.routeUrl) {
    blocks.push(`**Route:** [Download the GPX file](${safeUrl(links.routeUrl)}). The map is on the event page.`);
  }
  blocks.push(
    `[View the event](${page}) · [Add it to your calendar](${calendar})`,
    "Plans changed? Please unregister on the event page so someone on the waitlist can take your spot.",
    `See you ${when === "tomorrow" ? "tomorrow" : "there"},\nYas Rise Community`,
  );
  return {
    subject: clip(subject, 200),
    previewText: `${formatEventWhen(event)}. Everything you need to know before you come.`,
    text: blocks.join("\n\n"),
  };
}

/** An admin's message, signed off with the event and its link. */
export function buildMessageEmail(
  event: EmailEvent,
  message: Pick<EventMessageInput, "subject" | "body">,
  links: EmailLinks,
): EmailContent {
  const { page } = eventPage(event, links.siteUrl);
  return {
    subject: message.subject,
    previewText: clip(message.body.replace(/[*#[\]]/g, "").replace(/\s+/g, " ").trim(), 120),
    text: [
      message.body,
      `**${inlineText(event.title)}** · ${formatEventWhen(event)}\n[View the event](${page})`,
    ].join("\n\n"),
  };
}

/** Footer line of every event email (replaces the newsletter's unsubscribe line). */
export function eventEmailFooterHtml(event: Pick<EmailEvent, "title">, replyable: boolean): string {
  const why = `You're receiving this because you signed up for or joined ${escapeEmailText(event.title)} with the Yas Rise Community.`;
  return replyable ? `${why} Questions? Just reply to this email.` : why;
}

/** The finished HTML of one event email. */
export function renderEventEmailHtml(
  content: EmailContent,
  event: Pick<EmailEvent, "title">,
  { replyable = false }: { replyable?: boolean } = {},
): string {
  return renderTransactionalHtml(content.text, {
    previewText: content.previewText,
    footerHtml: eventEmailFooterHtml(event, replyable),
  });
}
