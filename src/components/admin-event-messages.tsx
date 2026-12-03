"use client";

import { BellRing, Mail, Send } from "lucide-react";
import { useId, useState } from "react";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { sendEventMessageAction, sendEventReminderNowAction } from "@/lib/actions/event-messages-admin";
import {
  AUDIENCE_LABELS,
  BODY_MAX,
  EVENT_MESSAGE_AUDIENCES,
  SUBJECT_MAX,
  type AudienceCounts,
  type EventEmailSettings,
  type EventMessageAudience,
  type EventMessageKind,
  type EventMessageLogEntry,
} from "@/lib/event-email-content";
import { formatBerlinDateTime } from "@/lib/participants";

export interface AdminEventMessagesProps {
  eventId: string;
  /**
   * Group sizes for the audience picker: `audienceCounts(participants)` from
   * src/lib/event-email-content.ts, on the list the page already builds.
   */
  counts: AudienceCounts;
  /** Past events: no reminder button, and the picker starts on "Checked in". */
  isPast: boolean;
  /** Email history, newest first: `listEventMessages(eventId)`. */
  messages: EventMessageLogEntry[];
  /** `eventEmailSettings()` from src/lib/event-emails.ts (server-only). */
  settings: EventEmailSettings;
}

const KIND_LABELS: Record<EventMessageKind, string> = {
  message: "Message",
  reminder: "Reminder",
  waitlist_promoted: "Off the waitlist",
};

const fieldClass =
  "w-full rounded-lg border border-input bg-background px-2.5 text-body-small outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

const members = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;

function audienceLabel(audience: string | null): string {
  if (audience === "promoted") return "Moved up from the waitlist";
  return audience && audience in AUDIENCE_LABELS
    ? AUDIENCE_LABELS[audience as EventMessageAudience]
    : (audience ?? "—");
}

/** "10 of 12 can be emailed — 2 signed in with Strava and have no email." */
function reachHint({ total, reachable }: { total: number; reachable: number }): string {
  if (total === 0) return "Nobody in this group yet.";
  if (reachable === total) return `All ${total} have an email address.`;
  const missing = total - reachable;
  return `${reachable} of ${total} can be emailed: ${missing} signed in with Strava and ${missing === 1 ? "has" : "have"} no email address.`;
}

/**
 * Admin event page: email the event's participants (a dialog with audience,
 * subject and message), send the day-before reminder early, and see what
 * went out (reminders, messages, waitlist "you're in" emails). Mounted by
 * the admin event page with the props documented above.
 */
export function AdminEventMessages({ eventId, counts, isPast, messages, settings }: AdminEventMessagesProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [audience, setAudience] = useState<EventMessageAudience>(isPast ? "checked_in" : "confirmed");
  const [bodyLength, setBodyLength] = useState(0);
  const reachable = counts[audience].reachable;
  const replyTo = settings.replyTo ?? settings.from;

  return (
    <Card id="emails">
      <CardHeader className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="text-body font-semibold">Emails</CardTitle>
          <CardDescription className="text-caption">
            {isPast
              ? "Write to the people who registered or took part."
              : "Confirmed members get a reminder email the evening before (Berlin time)."}
          </CardDescription>
        </div>
        <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:justify-end">
          {!isPast && (
            <ActionForm
              action={sendEventReminderNowAction.bind(null, eventId)}
              confirm="Send the reminder now to every confirmed member who hasn't had it yet? The day-before email then skips them."
            >
              <SubmitButton
                variant="outline"
                icon={<BellRing aria-hidden="true" />}
                disabled={!settings.configured}
                className="h-11 w-full sm:h-8 sm:w-auto"
              >
                Send reminder now
              </SubmitButton>
            </ActionForm>
          )}
          <Button
            onClick={() => setOpen(true)}
            disabled={!settings.configured}
            className="h-11 w-full sm:h-8 sm:w-auto"
          >
            <Mail aria-hidden="true" />
            Email participants
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {!settings.configured && (
          <p className="rounded-lg bg-muted px-3 py-2 text-caption">
            Email isn&apos;t set up on this server (RESEND_API_KEY is missing), so sending is off.
          </p>
        )}

        {messages.length === 0 ? (
          <p className="text-caption text-muted-foreground">No emails sent for this event yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border" aria-label="Emails sent">
            {messages.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-body-small font-medium [overflow-wrap:anywhere]">{m.subject}</p>
                  <Badge variant={m.kind === "message" ? "outline" : "secondary"}>{KIND_LABELS[m.kind]}</Badge>
                </div>
                <p className="text-caption text-muted-foreground">
                  {audienceLabel(m.audience)} · {members(m.recipients)} ·{" "}
                  <time dateTime={m.createdAt}>{formatBerlinDateTime(m.createdAt)}</time> ·{" "}
                  {m.sentBy ?? "Automatic"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Email participants</DialogTitle>
            <DialogDescription>
              Each member gets their own copy; nobody sees the other addresses.
            </DialogDescription>
          </DialogHeader>

          <ActionForm
            action={sendEventMessageAction.bind(null, eventId)}
            confirm={`Send this email to ${members(reachable)} (${AUDIENCE_LABELS[audience]})?`}
            resetOnSuccess
            onSuccess={() => {
              setBodyLength(0);
              setOpen(false);
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-audience`} className="text-caption font-medium">
                Send to
              </label>
              <select
                id={`${id}-audience`}
                name="audience"
                value={audience}
                onChange={(event) => setAudience(event.target.value as EventMessageAudience)}
                aria-describedby={`${id}-audience-hint`}
                className={`${fieldClass} h-11 sm:h-9`}
              >
                {EVENT_MESSAGE_AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {AUDIENCE_LABELS[a]} ({counts[a].reachable})
                  </option>
                ))}
              </select>
              <p id={`${id}-audience-hint`} className="text-caption text-muted-foreground" aria-live="polite">
                {reachHint(counts[audience])}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-subject`} className="text-caption font-medium">
                Subject
              </label>
              <Input
                id={`${id}-subject`}
                name="subject"
                required
                maxLength={SUBJECT_MAX}
                autoComplete="off"
                className="h-11 sm:h-9"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={`${id}-body`} className="text-caption font-medium">
                  Message
                </label>
                <span className="text-caption text-muted-foreground tabular-nums" aria-hidden="true">
                  {bodyLength}/{BODY_MAX}
                </span>
              </div>
              <textarea
                id={`${id}-body`}
                name="body"
                required
                rows={8}
                maxLength={BODY_MAX}
                onChange={(event) => setBodyLength(event.target.value.length)}
                aria-describedby={`${id}-body-hint`}
                className={`${fieldClass} min-h-40 resize-y py-2`}
              />
              <p id={`${id}-body-hint`} className="text-caption text-muted-foreground">
                Plain text: a blank line starts a new paragraph, **bold**, lines starting with “- ” become a
                list, links work as they are. The event&apos;s name, date and link are added at the end.
              </p>
            </div>

            <p className="rounded-lg bg-muted px-3 py-2 text-caption [overflow-wrap:anywhere]">
              Sent from <span className="font-medium">{settings.from}</span>. Replies go to{" "}
              <span className="font-medium">{replyTo}</span>. Strava sign-ins without an email address are
              skipped.
            </p>

            <DialogFooter>
              <DialogClose render={<Button variant="outline" className="h-11 sm:h-8" />}>Cancel</DialogClose>
              <SubmitButton
                icon={<Send aria-hidden="true" />}
                disabled={reachable === 0 || !settings.configured}
                className="h-11 sm:h-8"
              >
                Send to {members(reachable)}
              </SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
