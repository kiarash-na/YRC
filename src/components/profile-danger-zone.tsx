"use client";

import { Trash2 } from "lucide-react";
import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteMyAccount } from "@/lib/actions/account";
import { safeNext } from "@/lib/safe-next";

const CONFIRM_TEXT = "DELETE";

/**
 * "Delete my account" on /profile/settings: the member types DELETE to
 * unlock it; the server checks it again (src/lib/actions/account.ts). On
 * success the session is gone, so this does a full page load to the notice.
 */
export function ProfileDangerZone({ blockedReason }: { blockedReason?: string }) {
  const inputId = useId();
  const errorId = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const matches = value.trim() === CONFIRM_TEXT;

  function onDelete() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteMyAccount(value);
        if (result.ok) {
          window.location.assign(safeNext(result.redirectTo ?? "/"));
          return;
        }
        setError(result.error);
      } catch {
        setError("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  if (blockedReason) {
    return <p className="rounded-lg bg-muted px-4 py-3 text-body-small">{blockedReason}</p>;
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (matches && !isPending) onDelete();
      }}
      className="flex flex-col gap-3"
    >
      <label htmlFor={inputId} className="text-body-small">
        Type <span className="font-semibold select-all">{CONFIRM_TEXT}</span> to confirm.
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          id={inputId}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-11 sm:h-9 sm:max-w-48"
        />
        <Button
          type="submit"
          variant="destructive"
          className="h-11 gap-1.5 bg-destructive text-white hover:bg-destructive/90 sm:h-9 dark:bg-destructive dark:hover:bg-destructive/90"
          disabled={!matches || isPending}
        >
          <Trash2 aria-hidden="true" />
          {isPending ? "Deleting…" : "Delete my account"}
        </Button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-caption text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
