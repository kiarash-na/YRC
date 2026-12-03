"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { validateEventMessage, type EventMessageLogEntry } from "@/lib/event-email-content";
import { getEventMessages, sendEventMessage, sendEventReminderNow } from "@/lib/event-emails";

/**
 * Admin emails to an event's participants (the "Email participants" dialog
 * and "Send reminder now" on the admin event page). Every action re-checks
 * requireAdmin(); the sending, the Strava-placeholder filter and the log
 * live in src/lib/event-emails.ts. Results feed <ActionForm> toasts.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_GONE = "That event doesn't exist any more.";

const members = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;

/** "· 2 without an email address skipped · 1 couldn't be sent" */
function extras(skipped: number, failed: number): string {
  let text = "";
  if (skipped) text += ` · ${skipped} without an email address skipped`;
  if (failed) text += ` · ${failed} couldn't be sent (try again later)`;
  return text;
}

/** "Email participants": subject + body to one audience of the event. */
export async function sendEventMessageAction(eventId: string, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  if (!UUID_RE.test(eventId)) return { ok: false, error: EVENT_GONE };

  const valid = validateEventMessage({
    subject: formData.get("subject"),
    body: formData.get("body"),
    audience: formData.get("audience"),
  });
  if (!valid.ok) return valid;

  const result = await sendEventMessage(eventId, valid.value, user.id);
  if (!result.ok) return result;

  revalidatePath(`/admin/events/${eventId}`);
  return { ok: true, message: `Email sent to ${members(result.sent)}${extras(result.skipped, result.failed)}` };
}

/** "Send reminder now": confirmed members who haven't had the reminder yet. */
export async function sendEventReminderNowAction(eventId: string): Promise<ActionResult> {
  const { user } = await requireAdmin();
  if (!UUID_RE.test(eventId)) return { ok: false, error: EVENT_GONE };

  const result = await sendEventReminderNow(eventId, user.id);
  if (!result.ok) return result;

  revalidatePath(`/admin/events/${eventId}`);
  if (result.sent === 0 && result.skipped === 0 && result.failed === 0) {
    return {
      ok: true,
      message: "Nobody's waiting for a reminder: every confirmed member already has it (or nobody's confirmed yet).",
    };
  }
  if (result.sent === 0) {
    return { ok: true, message: `No reminder sent${extras(result.skipped, result.failed)}` };
  }
  return { ok: true, message: `Reminder sent to ${members(result.sent)}${extras(result.skipped, result.failed)}` };
}

/** The event's email history (reminders, messages, waitlist), newest first. */
export async function listEventMessages(eventId: string): Promise<EventMessageLogEntry[]> {
  const { admin } = await requireAdmin();
  return getEventMessages(admin, eventId);
}
