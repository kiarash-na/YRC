"use client";

import { useState, useTransition } from "react";

import { setMyStravaJoinSync } from "@/lib/actions/strava-joins";
import { cn } from "@/lib/utils";

interface ProfileStravaJoinSyncProps {
  enabled: boolean;
  /** Last check (ISO), when on. */
  checkedAt: string | null;
  /** Why the last check failed, when it did. */
  error: string | null;
}

const checkedFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * /profile/settings → Strava connection: "Add me to events I join on
 * Strava" (the member's consent for the Strava join sync, migration 0021).
 * Saves on change.
 */
export function ProfileStravaJoinSync({ enabled: initial, checkedAt, error }: ProfileStravaJoinSyncProps) {
  const [enabled, setEnabled] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = (next: boolean) => {
    setMessage(null);
    setEnabled(next);
    startTransition(async () => {
      const result = await setMyStravaJoinSync(next).catch(() => ({ status: "error" as const }));
      if (result.status === "enabled") {
        const added = result.changes.filter((c) => c.status === "registered" || c.status === "waitlisted").length;
        setMessage({
          ok: true,
          text: added
            ? `On. You joined ${added} upcoming ${added === 1 ? "event" : "events"} on Strava, so you're on ${added === 1 ? "its" : "their"} list here now.`
            : "On. Join a YRC event on Strava and you show up on its list here.",
        });
      } else if (result.status === "disabled") {
        setMessage({ ok: true, text: "Off. Registrations you already have stay; cancel them on the event page." });
      } else {
        setEnabled(!next);
        setMessage({
          ok: false,
          text:
            result.status === "no_strava"
              ? "Log in with Strava once more, then turn this on."
              : "Couldn't save. Please try again.",
        });
      }
    });
  };

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <label className="flex items-start gap-3 text-body-small font-medium">
        <input
          type="checkbox"
          checked={enabled}
          disabled={pending}
          onChange={(e) => toggle(e.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-yrc-accent"
        />
        Add me to events I join on the Strava club
      </label>
      <p className="text-caption text-muted-foreground">
        When you join a YRC event on Strava, you show up on its list here too, and leaving it there takes
        you off. We only check your own joins for YRC events, using your Strava login, and organisers see
        you on the list like any registration.
      </p>
      {enabled && !message && (error || checkedAt) && (
        <p className={cn("text-caption", error ? "text-destructive" : "text-muted-foreground")}>
          {error ?? `Last checked ${checkedFormat.format(new Date(checkedAt as string))}.`}
        </p>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={cn("text-caption", message.ok ? "text-green-600" : "text-destructive")}>
          {message.text}
        </p>
      )}
    </div>
  );
}
