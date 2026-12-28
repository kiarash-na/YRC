import "server-only";

import { createHash } from "node:crypto";

import type { Resend } from "resend";

import { SERVER, type Admin } from "@/db/access";
import * as db from "@/db/events";
import { emailsOf, namesOf } from "@/db/members";
import { promoteWaitlist } from "@/db/registrations";
import { orElse } from "@/lib/action-result";
import { routeGpxUrl } from "@/lib/content-shared";
import {
  AUDIENCE_LABELS,
  berlinTomorrow,
  buildMessageEmail,
  buildPromotionEmail,
  buildReminderEmail,
  chunk,
  renderEventEmailHtml,
  selectAudience,
  splitByEmail,
  validateEventMessage,
  type EmailEvent,
  type EventEmailSettings,
  type EventMessageAudience,
  type EventMessageLogEntry,
} from "@/lib/event-email-content";
import { berlinToday, displayName, isEventOver } from "@/lib/participants";
import { mailWorks, resend } from "@/lib/resend";
import { SITE_URL } from "@/lib/site";

/*
 * Event emails (transactional, via Resend's batch API): waitlist
 * promotions, day-before reminders and admin messages to an event's
 * participants. Server-only; callers check requireAdmin() where an admin
 * triggers the send. The texts and the pure logic live in
 * src/lib/event-email-content.ts.
 *
 * Safety rules:
 *  - Only real addresses are emailed (Strava placeholders never).
 *  - Bookkeeping columns (promotion_notified_at, reminder_sent_at) are set
 *    only for the emails Resend accepted — plus members we can't email at
 *    all, so they aren't picked up again. A batch that fails as a whole is
 *    retried once at once; whatever still failed (or whose address couldn't
 *    be looked up) stays unmarked: promotions go out on the next run, a
 *    reminder only while the event is still ahead ("Send reminder now"
 *    works until the event day ends). Failures show in the job's log line.
 *  - Every batch carries an Idempotency-Key (kind + event + date + payload
 *    hash): if a run is repeated after Resend accepted but before the rows
 *    were marked, Resend answers from its 24-hour key cache instead of
 *    sending twice. Two runs at the same moment (the job and an admin
 *    action) see the same rows, build the same payload and so share a key.
 *    Sending is at-least-once on purpose: rows are marked after the send,
 *    not claimed before it, so a run that dies mid-send never swallows a
 *    "you're in" email — the worst case is a rare duplicate.
 *  - Nothing here throws into its caller; while the switch `mail` is off every
 *    mail is kept in the outbox and counts as sent (src/lib/resend.ts).
 */

const DEFAULT_FROM = "Yas Rise <events@mail.yasrise.run>";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Resend's default rate limit is a few requests per second — pace batches. */
const BATCH_PAUSE_MS = 600;

const NOT_CONFIGURED = "Email isn't set up on this server (RESEND_API_KEY is missing), so nothing was sent.";
const EVENT_GONE = "That event doesn't exist any more.";
const GENERIC = "Something went wrong. Nothing was sent — try again in a minute.";
const SEND_FAILED = "The email service didn't accept the emails. Nothing was sent — try again in a minute.";

export async function eventEmailSettings(): Promise<EventEmailSettings> {
  return {
    configured: await mailWorks(),
    from: process.env.EVENT_EMAIL_FROM || DEFAULT_FROM,
    replyTo: process.env.EVENT_EMAIL_REPLY_TO || null,
  };
}

/** Null when mails are switched on but the key is missing. */
async function mailClient(category: EventMessageCategory): Promise<Resend | null> {
  return (await mailWorks()) ? resend(category) : null;
}
type EventMessageCategory = "waitlist_promoted" | "event_reminder" | "event_message";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

interface Outgoing {
  /** What gets marked once Resend accepts it (registration or profile id). */
  ref: string;
  to: string;
  subject: string;
  html: string;
}

interface SendOutcome {
  /** `ref`s of the emails Resend accepted. */
  accepted: string[];
  failed: number;
}

/** Idempotency-Key for one batch: kind/event/date plus a hash of the payload. */
export function batchIdempotencyKey(base: string, payload: unknown): string {
  const hash = createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 32);
  return `yrc/${base}/${hash}`;
}

type BatchPayload = Parameters<Resend["batch"]["send"]>[0];
type BatchOptions = Parameters<Resend["batch"]["send"]>[1];
/** Per-email refusals of a permissive batch (index into the payload). */
type BatchRefusals = { errors?: { index: number; message: string }[] };

/** One batch call; null when it failed as a whole (logged). */
async function trySend(
  client: Resend,
  payload: BatchPayload,
  options: BatchOptions,
  category: string,
): Promise<BatchRefusals | null> {
  try {
    const res = await client.batch.send(payload, options);
    if (res.error || !res.data) {
      console.error(`Event email batch (${category}) failed:`, res.error?.name, res.error?.message);
      return null;
    }
    return res.data as BatchRefusals;
  } catch (error) {
    console.error(`Event email batch (${category}) threw:`, error);
    return null;
  }
}

/**
 * Send through Resend's batch API, ≤100 per call. Permissive validation, so
 * one bad address doesn't sink the rest: its index comes back in `errors`.
 */
async function sendAll(
  client: Resend,
  emails: readonly Outgoing[],
  keyBase: string,
  category: string,
): Promise<SendOutcome> {
  const { from, replyTo } = await eventEmailSettings();
  const accepted: string[] = [];
  let failed = 0;

  for (const [i, group] of chunk(emails).entries()) {
    if (i > 0) await pause(BATCH_PAUSE_MS);
    const payload = group.map((email) => ({
      from,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      ...(replyTo ? { replyTo } : {}),
      tags: [{ name: "category", value: category }],
    }));
    const options = {
      idempotencyKey: batchIdempotencyKey(keyBase, payload),
      batchValidation: "permissive" as const,
    };
    // One retry for a whole-batch failure (rate limit, 5xx, network). Same
    // idempotency key: if the first try did go through, Resend answers from
    // its key cache instead of sending again.
    let res = await trySend(client, payload, options, category);
    if (!res) {
      await pause(BATCH_PAUSE_MS * 2);
      res = await trySend(client, payload, options, category);
    }
    if (!res) {
      failed += group.length;
      continue;
    }
    const rejected = new Set((res.errors ?? []).map((e) => e.index));
    group.forEach((email, index) => {
      if (rejected.has(index)) failed += 1;
      else accepted.push(email.ref);
    });
    if (rejected.size) {
      console.error(
        `Event email batch (${category}): ${rejected.size} rejected:`,
        (res.errors ?? []).map((e) => e.message).join("; "),
      );
    }
  }
  return { accepted, failed };
}

// ---------------------------------------------------------------------------
// Database helpers
// ---------------------------------------------------------------------------

/** Address and first name of these members. */
async function peopleOf(ids: readonly string[]) {
  const [emails, names] = await Promise.all([emailsOf(SERVER, ids), namesOf(SERVER, ids)]);
  return { emails, firstName: (id: string) => names.get(id)?.first_name ?? null };
}

async function markSent(kind: "promotion" | "reminder", registrationIds: readonly string[]): Promise<void> {
  if (!registrationIds.length) return;
  try {
    await db.markEventMails(SERVER, kind, registrationIds);
  } catch (error) {
    console.error(`Event emails: marking the ${kind} mails failed:`, error);
  }
}

async function logMessage(row: Parameters<typeof db.logEventMessage>[1]): Promise<void> {
  try {
    await db.logEventMessage(SERVER, { ...row, subject: row.subject.slice(0, 200), body: row.body.slice(0, 20_000) });
  } catch (error) {
    console.error("Event emails: logging the message failed:", error);
  }
}

function routeUrl(event: EmailEvent): string | null {
  return event.route_gpx_path ? `${SITE_URL}${routeGpxUrl(event.route_gpx_path)}` : null;
}

// ---------------------------------------------------------------------------
// Waitlist promotions
// ---------------------------------------------------------------------------

/**
 * Emails every member whose waitlist spot was confirmed (promoted_at set)
 * and who hasn't been told yet (promotion_notified_at null), then marks them
 * notified. Limit to one event with `eventId`, or sweep all upcoming events.
 * Returns how many members were notified. Never throws.
 */
export async function notifyPromotions(eventId?: string): Promise<number> {
  try {
    const client = await mailClient("waitlist_promoted");
    if (!client) {
      console.warn("notifyPromotions: RESEND_API_KEY is not set — promotion emails not sent.");
      return 0;
    }
    if (eventId !== undefined && !UUID_RE.test(eventId)) return 0;

    const now = new Date();
    const upcoming = (await db.listEvents({ past: false, ...(eventId ? { ids: [eventId.toLowerCase()] } : {}) })).filter(
      (event) => !isEventOver(event, berlinToday(now)),
    );
    const regs = upcoming.length ? await db.dueEventMails(SERVER, "promotion", upcoming.map((event) => event.id)) : [];
    if (regs.length === 0) return 0;

    const { emails, firstName } = await peopleOf(regs.map((r) => r.profile_id));
    const { replyTo } = await eventEmailSettings();

    let notified = 0;
    for (const { id } of upcoming) {
      const rows = regs.filter((r) => r.event_id === id);
      const event = rows.length ? await db.getEvent({ id }) : null;
      if (!event) continue;

      const { reachable, unreachable, unknown } = splitByEmail(rows, emails);
      if (unknown.length) console.error(`notifyPromotions: no account found for ${unknown.length} member(s); retried next run.`);
      const outgoing = reachable.map((row) => {
        const content = buildPromotionEmail(event, firstName(row.profile_id), { siteUrl: SITE_URL });
        return {
          ref: row.id,
          to: row.email,
          subject: content.subject,
          html: renderEventEmailHtml(content, event, { replyable: Boolean(replyTo) }),
        };
      });
      const { accepted } = await sendAll(
        client,
        outgoing,
        `waitlist-promoted/${event.id}/${berlinToday(now)}`,
        "waitlist_promoted",
      );
      // No email address: nothing to send, ever — don't scan them again.
      await markSent("promotion", [...accepted, ...unreachable.map((r) => r.id)]);

      if (accepted.length > 0) {
        const generic = buildPromotionEmail(event, null, { siteUrl: SITE_URL });
        await logMessage({
          event_id: event.id,
          kind: "waitlist_promoted",
          subject: generic.subject,
          body: generic.text,
          audience: "promoted",
          recipients: accepted.length,
          sent_by: null,
        });
      }
      notified += accepted.length;
    }
    return notified;
  } catch (error) {
    console.error("notifyPromotions failed:", error);
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Reminders
// ---------------------------------------------------------------------------

export interface ReminderOutcome {
  eventId: string;
  slug: string;
  /** Reminders Resend accepted. */
  sent: number;
  /** Confirmed members without an email address (marked, not emailed). */
  skipped: number;
  /** Emails Resend refused or that errored; retried on the next run. */
  failed: number;
}

/** Remind every confirmed member of one event who hasn't had the reminder. */
async function remindEvent(
  client: Resend,
  event: EmailEvent,
  sentBy: string | null,
  now: Date,
): Promise<ReminderOutcome> {
  const outcome: ReminderOutcome = { eventId: event.id, slug: event.slug, sent: 0, skipped: 0, failed: 0 };
  const rows = await db.dueEventMails(SERVER, "reminder", [event.id]);
  if (rows.length === 0) return outcome;

  const { emails, firstName } = await peopleOf(rows.map((r) => r.profile_id));
  const { reachable, unreachable, unknown } = splitByEmail(rows, emails);
  if (unknown.length) console.error(`Reminders: no account found for ${unknown.length} member(s); retried next run.`);
  const links = { siteUrl: SITE_URL, routeUrl: routeUrl(event) };
  const today = berlinToday(now);
  const { replyTo } = await eventEmailSettings();

  const outgoing = reachable.map((row) => {
    const content = buildReminderEmail(event, firstName(row.profile_id), links, today);
    return {
      ref: row.id,
      to: row.email,
      subject: content.subject,
      html: renderEventEmailHtml(content, event, { replyable: Boolean(replyTo) }),
    };
  });
  const { accepted, failed } = await sendAll(
    client,
    outgoing,
    `reminder/${event.id}/${event.event_date}`,
    "event_reminder",
  );
  await markSent("reminder", [...accepted, ...unreachable.map((r) => r.id)]);

  if (accepted.length > 0) {
    const generic = buildReminderEmail(event, null, links, today);
    await logMessage({
      event_id: event.id,
      kind: "reminder",
      subject: generic.subject,
      body: generic.text,
      audience: "confirmed",
      recipients: accepted.length,
      sent_by: sentBy,
    });
  }
  return { ...outcome, sent: accepted.length, skipped: unreachable.length, failed: failed + unknown.length };
}

export interface ReminderRun {
  /** The Berlin date the reminders are about (tomorrow). */
  date: string;
  /** RESEND_API_KEY is set. */
  configured: boolean;
  sent: number;
  events: ReminderOutcome[];
}

/**
 * The daily job: remind confirmed members of every event that starts
 * tomorrow (Berlin). Safe to run twice — reminded rows are skipped.
 * Never throws.
 */
export async function sendEventReminders(now: Date = new Date()): Promise<ReminderRun> {
  const run: ReminderRun = { date: berlinTomorrow(now), configured: false, sent: 0, events: [] };
  const client = await mailClient("event_reminder");
  if (!client) {
    console.warn("sendEventReminders: RESEND_API_KEY is not set — reminders not sent.");
    return run;
  }
  run.configured = true;
  try {
    for (const { id } of await db.listEvents({ on: run.date, past: false })) {
      const event = await db.getEvent({ id });
      if (!event) continue;
      const outcome = await remindEvent(client, event, null, now);
      run.events.push(outcome);
      run.sent += outcome.sent;
    }
  } catch (error) {
    console.error("sendEventReminders failed:", error);
  }
  return run;
}

export type EventEmailResult =
  | { ok: true; sent: number; skipped: number; failed: number }
  | { ok: false; error: string };

/**
 * Admin "Send reminder now": the reminder goes to confirmed members of an
 * upcoming event who haven't had it yet (the daily job then skips them).
 */
export async function sendEventReminderNow(eventId: string, sentBy: string | null = null): Promise<EventEmailResult> {
  try {
    if (!UUID_RE.test(eventId)) return { ok: false, error: EVENT_GONE };
    const client = await mailClient("event_reminder");
    if (!client) return { ok: false, error: NOT_CONFIGURED };

    const now = new Date();
    const event = await db.getEvent({ id: eventId.toLowerCase() });
    if (!event) return { ok: false, error: EVENT_GONE };
    if (isEventOver(event, berlinToday(now))) return { ok: false, error: "This event is over, so there's nothing to remind anyone of." };

    const outcome = await remindEvent(client, event, sentBy, now);
    if (outcome.sent === 0 && outcome.failed > 0) return { ok: false, error: SEND_FAILED };
    return { ok: true, sent: outcome.sent, skipped: outcome.skipped, failed: outcome.failed };
  } catch (error) {
    console.error("sendEventReminderNow failed:", error);
    return { ok: false, error: GENERIC };
  }
}

// ---------------------------------------------------------------------------
// Admin messages
// ---------------------------------------------------------------------------

/** Profile ids in an audience of one event. */
async function audienceProfileIds(eventId: string, audience: EventMessageAudience): Promise<string[]> {
  const { registrations, attendance } = await db.eventPeople(SERVER, eventId);
  return audience === "checked_in"
    ? selectAudience(audience, [], attendance.map((row) => row.profile_id))
    : selectAudience(audience, registrations, []);
}

/** The same subject, body and audience went out in the last 24 hours. */
async function sentRecently(
  eventId: string,
  message: { subject: string; body: string; audience: EventMessageAudience },
  now: Date,
): Promise<boolean> {
  const since = now.getTime() - 24 * 60 * 60 * 1000;
  return (await db.eventMessages(SERVER, eventId, -1)).some(
    (m) =>
      m.kind === "message" &&
      Date.parse(m.created_at) >= since &&
      m.subject === message.subject &&
      m.body === message.body &&
      m.audience === message.audience,
  );
}

/**
 * Email an admin's message to one audience of an event: confirmed,
 * waitlisted, all (both) or checked_in. Logged in event_messages with the
 * admin and the number of recipients. Never throws.
 */
export async function sendEventMessage(
  eventId: string,
  input: { subject?: unknown; body?: unknown; audience?: unknown },
  sentBy: string | null = null,
): Promise<EventEmailResult> {
  try {
    const valid = validateEventMessage(input);
    if (!valid.ok) return valid;
    if (!UUID_RE.test(eventId)) return { ok: false, error: EVENT_GONE };
    const client = await mailClient("event_message");
    if (!client) return { ok: false, error: NOT_CONFIGURED };

    const now = new Date();
    const { subject, body, audience } = valid.value;
    const label = AUDIENCE_LABELS[audience];

    const event = await db.getEvent({ id: eventId.toLowerCase() });
    if (!event) return { ok: false, error: EVENT_GONE };

    const profileIds = await audienceProfileIds(event.id, audience);
    if (profileIds.length === 0) return { ok: false, error: `There's nobody in “${label}” yet, so there's no one to email.` };

    const emails = await emailsOf(SERVER, profileIds);
    const { reachable, unreachable } = splitByEmail(
      profileIds.map((id) => ({ profile_id: id })),
      emails,
    );
    if (reachable.length === 0) {
      // Nobody found at all: the lookup failed, not "no email addresses".
      if (unreachable.length === 0) return { ok: false, error: GENERIC };
      return {
        ok: false,
        error: `None of the ${profileIds.length} in “${label}” has an email address we can write to (Strava sign-ins don't share one).`,
      };
    }
    if (await sentRecently(event.id, valid.value, now)) {
      return {
        ok: false,
        error: "You sent this exact message to this group in the last 24 hours. Change the text to send it again.",
      };
    }

    const { replyTo } = await eventEmailSettings();
    const content = buildMessageEmail(event, { subject, body }, { siteUrl: SITE_URL });
    const html = renderEventEmailHtml(content, event, { replyable: Boolean(replyTo) });
    const { accepted, failed } = await sendAll(
      client,
      reachable.map((r) => ({ ref: r.profile_id, to: r.email, subject: content.subject, html })),
      `message/${event.id}/${berlinToday(now)}`,
      "event_message",
    );
    if (accepted.length === 0) return { ok: false, error: SEND_FAILED };

    await logMessage({
      event_id: event.id,
      kind: "message",
      subject,
      body,
      audience,
      recipients: accepted.length,
      sent_by: sentBy,
    });
    return { ok: true, sent: accepted.length, skipped: unreachable.length, failed };
  } catch (error) {
    console.error("sendEventMessage failed:", error);
    return { ok: false, error: GENERIC };
  }
}

/** The event's email log, newest first, with the sending admin's name. */
export async function getEventMessages(as: Admin, eventId: string, limit = 20): Promise<EventMessageLogEntry[]> {
  if (!UUID_RE.test(eventId)) return [];
  const rows = await orElse(db.eventMessages(as, eventId.toLowerCase(), limit), [], "getEventMessages");
  const senderIds = rows.map((r) => r.sent_by).filter((id): id is string => Boolean(id));
  const senders = senderIds.length ? await namesOf(as, senderIds) : new Map<string, never>();
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    subject: r.subject,
    audience: r.audience,
    recipients: r.recipients,
    createdAt: r.created_at,
    sentBy: r.sent_by ? (senders.has(r.sent_by) ? displayName(senders.get(r.sent_by)!) : "An admin") : null,
  }));
}

// ---------------------------------------------------------------------------
// Daily job
// ---------------------------------------------------------------------------

export interface EventEmailJobSummary {
  /** Berlin date of the run. */
  date: string;
  emailConfigured: boolean;
  /** Members moved from a waitlist into a free spot. */
  promoted: number;
  /** "You're in" emails sent. */
  promotionEmails: number;
  reminders: ReminderRun;
  /** Short descriptions of steps that failed (details are in the logs). */
  errors: string[];
}

/**
 * The daily job (worker/jobs.ts): fill free spots from the waitlists of
 * upcoming events with a capacity, tell everyone who got in, then send
 * tomorrow's reminders.
 */
export async function runEventEmailJob(now: Date = new Date()): Promise<EventEmailJobSummary> {
  const errors: string[] = [];
  let promoted = 0;
  try {
    const events = (await db.listEvents({ past: false })).filter(
      (event) => event.capacity !== null && !isEventOver(event, berlinToday(now)),
    );
    for (const event of events) {
      try {
        promoted += await promoteWaitlist(SERVER, event.id, now);
      } catch (error) {
        console.error("Reminders job: promoteWaitlist failed:", event.id, error);
        errors.push(`Couldn't fill free spots for event ${event.id}.`);
      }
    }
  } catch (error) {
    console.error("Reminders job: promoting waitlists failed:", error);
    errors.push("Promoting waitlists failed.");
  }

  const promotionEmails = await notifyPromotions();
  const reminders = await sendEventReminders(now);
  return {
    date: berlinToday(now),
    emailConfigured: (await eventEmailSettings()).configured,
    promoted,
    promotionEmails,
    reminders,
    errors,
  };
}
