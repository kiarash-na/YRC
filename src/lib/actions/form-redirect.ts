import "server-only";

import { redirect } from "next/navigation";

import { JS_SUBMIT_FIELD, type ActionResult } from "@/lib/action-result";
import { safeNext } from "@/lib/safe-next";

/**
 * Last step of a form action that returns `redirectTo`: a form posted
 * WITHOUT JavaScript (no JS_SUBMIT_FIELD, e.g. before the page's JS loaded)
 * gets a real server redirect, as before toasts existed; a JS submit gets the
 * result back and <ActionForm> navigates + toasts. Same-site paths only.
 */
export function finishFormAction(formData: FormData | undefined, result: ActionResult): ActionResult {
  const target = result.redirectTo;
  if (formData && !formData.has(JS_SUBMIT_FIELD) && target && safeNext(target) === target) {
    redirect(target);
  }
  return result;
}
