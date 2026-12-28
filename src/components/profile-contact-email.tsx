"use client";

import { MailCheck } from "lucide-react";
import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTurnstile } from "@/hooks/use-turnstile";
import { sendEmailVerification } from "@/lib/actions/account";

/**
 * "Email for event updates" on /profile/settings. Members with a real auth
 * email see it read-only; Strava-only members (placeholder email) enter an
 * address and get a verification link (src/lib/actions/account.ts).
 */
export function ProfileContactEmail({ email }: { email: string | null }) {
  const inputId = useId();
  const messageId = useId();
  const errorId = useId();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { widget, prepare, getToken } = useTurnstile();

  if (email) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-caption font-medium">Email address</span>
        <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-body-small break-all">
          {email}
        </p>
        <p className="text-caption text-muted-foreground">
          Event updates go here. Sign in by email with this address too.
        </p>
      </div>
    );
  }

  if (sentTo) {
    return (
      <div
        role="status"
        className="flex flex-col items-center gap-2 rounded-lg border border-border bg-muted/50 px-4 py-6 text-center"
      >
        <MailCheck aria-hidden="true" className="size-6 text-yrc-accent" />
        <p className="text-body-small font-semibold">Check your inbox</p>
        <p className="text-caption text-muted-foreground">
          We sent a link to <span className="font-medium break-all text-foreground">{sentTo}</span>.
          Open it within 24 hours, signed in to this account.
        </p>
        <Button
          type="button"
          variant="ghost"
          className="h-11 sm:h-9"
          onClick={() => setSentTo(null)}
        >
          Use a different address
        </Button>
      </div>
    );
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const typed = String(formData.get("email") ?? "").trim().toLowerCase();
    setError(null);
    startTransition(async () => {
      try {
        formData.set("turnstile", await getToken());
        const result = await sendEmailVerification(formData);
        if (result.ok) setSentTo(typed);
        else setError(result.error);
      } catch {
        setError("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} onFocus={prepare} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-caption font-medium">
          Email address
        </label>
        <Input
          id={inputId}
          name="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          maxLength={254}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${messageId} ${errorId}` : messageId}
          className="h-11 sm:h-9"
        />
        <p id={messageId} className="text-caption text-muted-foreground">
          We&apos;ll email you a link to confirm it. Then event updates go there, and you
          can sign in by email as well as with Strava.
        </p>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-caption text-destructive">
          {error}
        </p>
      )}
      {widget}
      <Button type="submit" variant="outline" disabled={isPending} className="h-11 w-full sm:h-9">
        {isPending ? "Sending…" : "Send confirmation link"}
      </Button>
    </form>
  );
}
