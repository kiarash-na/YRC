import "server-only";

import { createHash } from "node:crypto";

import { Resend } from "resend";

import { getAuthEmails } from "@/lib/admin-users";
import { routeGpxUrl } from "@/lib/content-shared";
import {
  AUDIENCE_LABELS,
  EMAIL_EVENT_COLUMNS,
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
  type EventMessageKind,
  type EventMessageLogEntry,
} from "@/lib/event-email-content";
import { berlinToday, displayName, isEventOver, type RegistrationStatus } from "@/lib/participants";
import { SITE_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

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
 *    works until the event day ends). Failures show in the cron summary.
 *  - Every batch carries an Idempotency-Key (kind + event + date + payload
 *    hash): if a run is repeated after Resend accepted but before the rows
 *    were marked, Resend answers from its 24-hour key cache instead of
 *    sending twice. Two runs at the same moment (the cron and an admin
 *    action) see the same rows, build the same payload and so share a key.
 *    Sending is at-least-once on purpose: rows are marked after the send,
 *    not claimed before it, so a run that dies mid-send never swallows a
 *    "you're in" email — the worst case is a rare duplicate.
 *  - Nothing here throws into its caller; without RESEND_API_KEY nothing is
 *    sent and the functions say so.
 */

const DEFAULT_FROM = "Yas Rise <events@mail.yasrise.run>";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Resend's default rate limit is a few requests per second — pace batches. */
const BATCH_PAUSE_MS = 600;

const NOT_CONFIGURED = "Email isn't set up on this server (RESEND_API_KEY is missing), so nothing was sent.";
const EVENT_GONE = "That event doesn't exist any more.";
const GENERIC = "Something went wrong. Nothing was sent — try again in a minute.";
const SEND_FAILED = "The email service didn't accept the emails. Nothing was sent — try again in a minute.";

type Admin = ReturnType<typeof createAdminClient>;

export function eventEmailSettings(): EventEmailSettings {
  return {
    configured: Boolean(process.env.RESEND_API_KEY),
    from: process.env.EVENT_EMAIL_FROM || DEFAULT_FROM,
    replyTo: process.env.EVENT_EMAIL_REPLY_TO || null,
  };
}

function resendClient(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  return key ? new Resend(key) : null;
}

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
  resend: Resend,
  payload: BatchPayload,
  options: BatchOptions,
  category: string,
): Promise<BatchRefusals | null> {
  try {
    const res = await resend.batch.send(payload, options);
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
  resend: Resend,
  emails: readonly Outgoing[],
  keyBase: string,
  category: string,
): Promise<SendOutcome> {
  const { from, replyTo } = eventEmailSettings();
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
    let res = await trySend(resend, payload, options, category);
    if (!res) {
      await pause(BATCH_PAUSE_MS * 2);
      res = await trySend(resend, payload, options, category);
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

async function firstNames(admin: Admin, ids: readonly string[]): Promise<Map<string, string | null>> {
  const names = new Map<string, string | null>();
  for (const group of chunk(ids, 100)) {
    const { data, error } = await admin.from("profiles").select("id, first_name").in("id", group);
    if (error) console.error("Event emails: loading names failed:", error.code, error.message);
    for (const row of (data ?? []) as { id: string; first_name: string | null }[]) {
      names.set(row.id, row.first_name);
    }
  }
  return names;
}

/** Stamp the bookkeeping column on these registrations (only if still empty). */
async function markSent(
  admin: Admin,
  column: "promotion_notified_at" | "reminder_sent_at",
  registrationIds: readonly string[],
  at: string,
): Promise<void> {
  for (const group of chunk(registrationIds, 100)) {
    const { error } = await admin
      .from("event_registrations")
      .update({ [column]: at })
      .in("id", group)
      .is(column, null);
    if (error) console.error(`Event emails: setting ${column} failed:`, error.code, error.message);
  }
}

async function logMessage(
  admin: Admin,
  row: {
    event_id: string;
    kind: EventMessageKind;
    subject: string;
    body: string;
    audience: string;
    recipients: number;
    sent_by: string | null;
  },
): Promise<void> {
  const { error } = await admin.from("event_messages").insert({
    ...row,
    subject: row.subject.slice(0, 200),
    body: row.body.slice(0, 20_000),
  });
  if (error) console.error("Event emails: logging the message failed:", error.code, error.message);
}

function routeUrl(event: EmailEvent): string | null {
  return event.route_gpx_path ? routeGpxUrl(event.route_gpx_path) : null;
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
    const resend = resendClient();
    if (!resend) {
      console.warn("notifyPromotions: RESEND_API_KEY is not set — promotion emails not sent.");
      return 0;
    }
    if (eventId !== undefined && !UUID_RE.test(eventId)) return 0;

    const admin = createAdminClient();
    const now = new Date();

    let eventsQuery = admin.from("events").select(EMAIL_EVENT_COLUMNS).eq("is_past", false);
    if (eventId) eventsQuery = eventsQuery.eq("id", eventId);
    const { data: eventRows, error: eventsError } = await eventsQuery;
    if (eventsError) {
      console.error("notifyPromotions: loading events failed:", eventsError.code, eventsError.message);
      return 0;
    }
    const events = ((eventRows ?? []) as EmailEvent[]).filter((e) => !isEventOver(e, berlinToday(now)));
    if (events.length === 0) return 0;

    const { data: regRows, error: regsError } = await admin
      .from("event_registrations")
      .select("id, event_id, profile_id")
      .in(
        "event_id",
        events.map((e) => e.id),
      )
      .eq("status", "confirmed")
      .not("promoted_at", "is", null)
      .is("promotion_notified_at", null);
    if (regsError) {
      console.error("notifyPromotions: loading registrations failed:", regsError.code, regsError.message);
      return 0;
    }
    const regs = (regRows ?? []) as { id: string; event_id: string; profile_id: string }[];
    if (regs.length === 0) return 0;

    const profileIds = [...new Set(regs.map((r) => r.profile_id))];
    const [emails, names] = await Promise.all([getAuthEmails(admin, profileIds), firstNames(admin, profileIds)]);
    const { replyTo } = eventEmailSettings();

    let notified = 0;
    for (const event of events) {
      const rows = regs.filter((r) => r.event_id === event.id);
      if (rows.length === 0) continue;

      const { reachable, unreachable, unknown } = splitByEmail(rows, emails);
      if (unknown.length) console.error(`notifyPromotions: no Auth record found for ${unknown.length} member(s); retried next run.`);
      const outgoing = reachable.map((row) => {
        const content = buildPromotionEmail(event, names.get(row.profile_id) ?? null, { siteUrl: SITE_URL });
        return {
          ref: row.id,
          to: row.email,
          subject: content.subject,
          html: renderEventEmailHtml(content, event, { replyable: Boolean(replyTo) }),
        };
      });
      const { accepted } = await sendAll(
        resend,
        outgoing,
        `waitlist-promoted/${event.id}/${berlinToday(now)}`,
        "waitlist_promoted",
      );
      // No email address: nothing to send, ever — don't scan them again.
      await markSent(admin, "promotion_notified_at", [...accepted, ...unreachable.map((r) => r.id)], now.toISOString());

      if (accepted.length > 0) {
        const generic = buildPromotionEmail(event, null, { siteUrl: SITE_URL });
        await logMessage(admin, {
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
  admin: Admin,
  resend: Resend,
  event: EmailEvent,
  sentBy: string | null,
  now: Date,
): Promise<ReminderOutcome> {
  const outcome: ReminderOutcome = { eventId: event.id, slug: event.slug, sent: 0, skipped: 0, failed: 0 };
  const { data, error } = await admin
    .from("event_registrations")
    .select("id, profile_id")
    .eq("event_id", event.id)
    .eq("status", "confirmed")
    .is("reminder_sent_at", null);
  if (error) {
    console.error("Reminders: loading registrations failed:", error.code, error.message);
    return outcome;
  }
  const rows = (data ?? []) as { id: string; profile_id: string }[];
  if (rows.length === 0) return outcome;

  const profileIds = rows.map((r) => r.profile_id);
  const [emails, names] = await Promise.all([getAuthEmails(admin, profileIds), firstNames(admin, profileIds)]);
  const { reachable, unreachable, unknown } = splitByEmail(rows, emails);
  if (unknown.length) console.error(`Reminders: no Auth record found for ${unknown.length} member(s); retried next run.`);
  const links = { siteUrl: SITE_URL, routeUrl: routeUrl(event) };
  const today = berlinToday(now);
  const { replyTo } = eventEmailSettings();

  const outgoing = reachable.map((row) => {
    const content = buildReminderEmail(event, names.get(row.profile_id) ?? null, links, today);
    return {
      ref: row.id,
      to: row.email,
      subject: content.subject,
      html: renderEventEmailHtml(content, event, { replyable: Boolean(replyTo) }),
    };
  });
  const { accepted, failed } = await sendAll(
    resend,
    outgoing,
    `reminder/${event.id}/${event.event_date}`,
    "event_reminder",
  );
  await markSent(admin, "reminder_sent_at", [...accepted, ...unreachable.map((r) => r.id)], now.toISOString());

  if (accepted.length > 0) {
    const generic = buildReminderEmail(event, null, links, today);
    await logMessage(admin, {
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
  const resend = resendClient();
  if (!resend) {
    console.warn("sendEventReminders: RESEND_API_KEY is not set — reminders not sent.");
    return run;
  }
  run.configured = true;
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("events")
      .select(EMAIL_EVENT_COLUMNS)
      .eq("event_date", run.date)
      .eq("is_past", false);
    if (error) {
      console.error("sendEventReminders: loading events failed:", error.code, error.message);
      return run;
    }
    for (const event of (data ?? []) as EmailEvent[]) {
      const outcome = await remindEvent(admin, resend, event, null, now);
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
    const resend = resendClient();
    if (!resend) return { ok: false, error: NOT_CONFIGURED };

    const admin = createAdminClient();
    const now = new Date();
    const { data: event, error } = await admin.from("events").select(EMAIL_EVENT_COLUMNS).eq("id", eventId).maybeSingle();
    if (error) {
      console.error("sendEventReminderNow: loading the event failed:", error.code, error.message);
      return { ok: false, error: GENERIC };
    }
    if (!event) return { ok: false, error: EVENT_GONE };
    if (isEventOver(event as EmailEvent, berlinToday(now))) return { ok: false, error: "This event is over, so there's nothing to remind anyone of." };

    const outcome = await remindEvent(admin, resend, event as EmailEvent, sentBy, now);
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
async function audienceProfileIds(
  admin: Admin,
  eventId: string,
  audience: EventMessageAudience,
): Promise<string[] | null> {
  if (audience === "checked_in") {
    const { data, error } = await admin.from("event_attendance").select("profile_id").eq("event_id", eventId);
    if (error) {
      console.error("Event message: loading check-ins failed:", error.code, error.message);
      return null;
    }
    return selectAudience(audience, [], ((data ?? []) as { profile_id: string }[]).map((r) => r.profile_id));
  }
  const { data, error } = await admin
    .from("event_registrations")
    .select("profile_id, status")
    .eq("event_id", eventId);
  if (error) {
    console.error("Event message: loading registrations failed:", error.code, error.message);
    return null;
  }
  return selectAudience(audience, (data ?? []) as { profile_id: string; status: RegistrationStatus | null }[], []);
}

/** The same subject, body and audience went out in the last 24 hours. */
async function sentRecently(
  admin: Admin,
  eventId: string,
  message: { subject: string; body: string; audience: EventMessageAudience },
  now: Date,
): Promise<boolean> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await admin
    .from("event_messages")
    .select("subject, body, audience")
    .eq("event_id", eventId)
    .eq("kind", "message")
    .gte("created_at", since);
  if (error) {
    console.error("Event message: checking recent messages failed:", error.code, error.message);
    return false;
  }
  return ((data ?? []) as { subject: string; body: string; audience: string | null }[]).some(
    (m) => m.subject === message.subject && m.body === message.body && m.audience === message.audience,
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
    const resend = resendClient();
    if (!resend) return { ok: false, error: NOT_CONFIGURED };

    const admin = createAdminClient();
    const now = new Date();
    const { subject, body, audience } = valid.value;
    const label = AUDIENCE_LABELS[audience];

    const { data: eventRow, error } = await admin.from("events").select(EMAIL_EVENT_COLUMNS).eq("id", eventId).maybeSingle();
    if (error) {
      console.error("sendEventMessage: loading the event failed:", error.code, error.message);
      return { ok: false, error: GENERIC };
    }
    if (!eventRow) return { ok: false, error: EVENT_GONE };
    const event = eventRow as EmailEvent;

    const profileIds = await audienceProfileIds(admin, eventId, audience);
    if (!profileIds) return { ok: false, error: GENERIC };
    if (profileIds.length === 0) return { ok: false, error: `There's nobody in “${label}” yet, so there's no one to email.` };

    const emails = await getAuthEmails(admin, profileIds);
    const { reachable, unreachable } = splitByEmail(
      profileIds.map((id) => ({ profile_id: id })),
      emails,
    );
    if (reachable.length === 0) {
      // Nobody found at all: the Auth lookup failed, not "no email addresses".
      if (unreachable.length === 0) return { ok: false, error: GENERIC };
      return {
        ok: false,
        error: `None of the ${profileIds.length} in “${label}” has an email address we can write to (Strava sign-ins don't share one).`,
      };
    }
    if (await sentRecently(admin, eventId, valid.value, now)) {
      return {
        ok: false,
        error: "You sent this exact message to this group in the last 24 hours. Change the text to send it again.",
      };
    }

    const { replyTo } = eventEmailSettings();
    const content = buildMessageEmail(event, { subject, body }, { siteUrl: SITE_URL });
    const html = renderEventEmailHtml(content, event, { replyable: Boolean(replyTo) });
    const { accepted, failed } = await sendAll(
      resend,
      reachable.map((r) => ({ ref: r.profile_id, to: r.email, subject: content.subject, html })),
      `message/${event.id}/${berlinToday(now)}`,
      "event_message",
    );
    if (accepted.length === 0) return { ok: false, error: SEND_FAILED };

    await logMessage(admin, {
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
export async function getEventMessages(admin: Admin, eventId: string, limit = 20): Promise<EventMessageLogEntry[]> {
  if (!UUID_RE.test(eventId)) return [];
  const { data, error } = await admin
    .from("event_messages")
    .select("id, kind, subject, audience, recipients, sent_by, created_at")
    .eq("event_id", eventId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("getEventMessages failed:", error.code, error.message);
    return [];
  }
  const rows = (data ?? []) as {
    id: string;
    kind: EventMessageKind;
    subject: string;
    audience: string | null;
    recipients: number;
    sent_by: string | null;
    created_at: string;
  }[];

  const senderIds = [...new Set(rows.map((r) => r.sent_by).filter((id): id is string => Boolean(id)))];
  const senders = new Map<string, string>();
  if (senderIds.length) {
    const { data: profiles } = await admin.from("profiles").select("id, first_name, last_name").in("id", senderIds);
    for (const p of (profiles ?? []) as { id: string; first_name: string | null; last_name: string | null }[]) {
      senders.set(p.id, displayName(p));
    }
  }
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    subject: r.subject,
    audience: r.audience,
    recipients: r.recipients,
    createdAt: r.created_at,
    sentBy: r.sent_by ? (senders.get(r.sent_by) ?? "An admin") : null,
  }));
}

// ---------------------------------------------------------------------------
// Daily job
// ---------------------------------------------------------------------------

export interface EventEmailCronSummary {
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
 * GET /api/cron/event-reminders: fill free spots from the waitlists of
 * upcoming events with a capacity, tell everyone who got in, then send
 * tomorrow's reminders.
 */
export async function runEventEmailCron(now: Date = new Date()): Promise<EventEmailCronSummary> {
  const errors: string[] = [];
  let promoted = 0;
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("events")
      .select("id, event_date, end_date, is_past")
      .eq("is_past", false)
      .not("capacity", "is", null);
    if (error) {
      console.error("Cron: loading events failed:", error.code, error.message);
      errors.push("Couldn't load the events with a capacity.");
    }
    const events = ((data ?? []) as { id: string; event_date: string; end_date: string | null; is_past: boolean }[])
      .filter((e) => !isEventOver(e, berlinToday(now)));
    for (const event of events) {
      const { data: moved, error: rpcError } = await admin.rpc("promote_waitlist", { p_event_id: event.id });
      if (rpcError) {
        console.error("Cron: promote_waitlist failed:", event.id, rpcError.code, rpcError.message);
        errors.push(`Couldn't fill free spots for event ${event.id}.`);
      } else {
        promoted += Number(moved ?? 0);
      }
    }
  } catch (error) {
    console.error("Cron: promoting waitlists failed:", error);
    errors.push("Promoting waitlists failed.");
  }

  const promotionEmails = await notifyPromotions();
  const reminders = await sendEventReminders(now);
  return {
    date: berlinToday(now),
    emailConfigured: eventEmailSettings().configured,
    promoted,
    promotionEmails,
    reminders,
    errors,
  };
}
