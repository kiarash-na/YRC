"use client";

import { LoaderCircle } from "lucide-react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { startTransition, useTransition, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { requestFormReset, useFormStatus } from "react-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { JS_SUBMIT_FIELD, type ActionResult } from "@/lib/action-result";
import { safeNext } from "@/lib/safe-next";

/*
 * Feedback for admin server actions that return an ActionResult
 * (src/lib/action-result.ts). Toasts render in the <Toaster> of the admin
 * layout, so use these inside /admin only.
 *
 *   <ActionForm action={updateThing.bind(null, id)}>
 *     <Input name="title" />
 *     <SubmitButton>Save</SubmitButton>
 *   </ActionForm>
 *
 * For calls that aren't a form submit (custom state, dialogs), use
 * useRunAction(): `run(() => someAction(args))` inside startTransition.
 */

const NETWORK_ERROR = "Couldn't reach the server. Check your connection and try again.";

type ActionFailure = Extract<ActionResult, { ok: false }>;

/**
 * Returns `run(call)`: awaits a server action, toasts its result (success →
 * message, failure → error) and follows its `redirectTo` with router.push.
 * A thrown call (offline, server crash) becomes an error toast;
 * redirect()/notFound() thrown by Next (e.g. requireAdmin() on an expired
 * session) are rethrown so the router handles them. Pass
 * `{ toastError: false }` to show the error inline instead. Resolves to the
 * result (typed as the action's own result, so extra fields such as `data`
 * stay usable) for any local state the caller updates.
 */
export function useRunAction() {
  const router = useRouter();

  return async function run<R extends ActionResult>(
    call: () => Promise<R>,
    { toastError = true }: { toastError?: boolean } = {},
  ): Promise<R | ActionFailure> {
    let result: R | ActionFailure;
    try {
      result = await call();
    } catch (error) {
      unstable_rethrow(error);
      console.error("Admin action failed:", error);
      result = { ok: false, error: NETWORK_ERROR };
    }

    const outcome: ActionResult = result;
    // Same-site paths only (the value comes from our own actions anyway).
    if (outcome.redirectTo && safeNext(outcome.redirectTo) === outcome.redirectTo) {
      router.push(outcome.redirectTo);
    }
    if (!outcome.ok) {
      if (toastError) toast.error(outcome.error, { duration: 10_000 });
    } else if (outcome.message) {
      toast.success(outcome.message);
    }
    return result;
  };
}

type ActionFormProps = Omit<ComponentProps<"form">, "action" | "onSubmit"> & {
  /** Server action returning an ActionResult; bind ids first (`action.bind(null, id)`). */
  action: (formData: FormData) => Promise<ActionResult>;
  /** Asks with window.confirm() first; cancelling sends nothing. */
  confirm?: string;
  /** Clear the fields after success ("add" forms). Edit forms keep what was saved. */
  resetOnSuccess?: boolean;
  /** Runs after a successful submit (e.g. close a dialog). */
  onSuccess?: (result: Extract<ActionResult, { ok: true }>) => void;
};

/**
 * A <form> for an admin server action: toasts the outcome, follows
 * `redirectTo`, and puts its <SubmitButton>s into a pending state.
 *
 * On failure every field keeps what the admin typed (a plain
 * <form action={…}> would be reset by React, even when the save failed).
 * After success, file inputs are cleared (a file is sent once) and the rest
 * stays as saved unless `resetOnSuccess`. Without JS the form still posts to
 * the server action (no toast; actions that move on use finishFormAction()
 * to redirect), except `confirm` forms, which need JS.
 */
export function ActionForm({ action, confirm, resetOnSuccess = false, onSuccess, children, ...props }: ActionFormProps) {
  const run = useRunAction();
  const [isPending, startPending] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || (confirm && !window.confirm(confirm))) return;
    const form = event.currentTarget;
    const formData = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
    // Tells the action this is a JS submit: no-JS posts get a server redirect.
    formData.set(JS_SUBMIT_FIELD, "1");
    // Starting a transition inside the submit event also marks this form as
    // pending for React, so useFormStatus() (SubmitButton) sees it.
    startPending(async () => {
      const result = await run(() => action(formData));
      if (!result.ok || result.redirectTo) return;
      for (const input of form.querySelectorAll<HTMLInputElement>('input[type="file"]')) input.value = "";
      if (resetOnSuccess) startTransition(() => requestFormReset(form));
      onSuccess?.(result);
    });
  }

  return (
    <form
      {...props}
      // React types form actions as returning void; a server action returning
      // a result works the same for the no-JS post.
      action={confirm ? undefined : (action as unknown as (formData: FormData) => Promise<void>)}
      onSubmit={onSubmit}
    >
      {children}
    </form>
  );
}

type SubmitButtonProps = Omit<ComponentProps<typeof Button>, "type"> & {
  /** Leading icon; swapped for a spinner while the form submits. */
  icon?: ReactNode;
};

/**
 * Submit button for <ActionForm> (or any <form> with a function action):
 * disabled, with a spinner, while its form is submitting. Icon-only buttons
 * need an aria-label.
 */
export function SubmitButton({ icon, disabled, children, ...props }: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button {...props} type="submit" disabled={pending || disabled}>
      {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : icon}
      {children}
    </Button>
  );
}
