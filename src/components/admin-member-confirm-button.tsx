"use client";

import { LoaderCircle } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";

import { useRunAction } from "@/components/admin-action-form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";

/**
 * A button that asks in a dialog before running an admin server action
 * (bind its arguments first: `action={removeThing.bind(null, id)}`), then
 * toasts the result. Used on the member page (remove a booking, block or
 * unblock sign-in).
 */
export function AdminMemberConfirmButton({
  action,
  label,
  icon,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
  className,
  "aria-label": ariaLabel,
}: {
  action: () => Promise<ActionResult>;
  label: ReactNode;
  icon?: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const run = useRunAction();

  const onConfirm = () => {
    startTransition(async () => {
      await run(() => action());
      setOpen(false);
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
      <AlertDialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={ariaLabel}
            className={cn(
              "h-11 gap-1.5 sm:h-8",
              destructive && "text-destructive hover:bg-destructive/10 hover:text-destructive",
              className,
            )}
            disabled={isPending}
          />
        }
      >
        {isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : icon}
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-h4">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-body-small">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending} className="h-11 sm:h-8">
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            className={cn(
              "h-11 gap-1.5 sm:h-8",
              destructive &&
                "bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90",
            )}
            disabled={isPending}
            onClick={onConfirm}
          >
            {isPending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
