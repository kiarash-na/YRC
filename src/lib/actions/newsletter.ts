"use server";

import { headers } from "next/headers";

import { SERVER } from "@/db/access";
import { subscribe } from "@/db/mail";
import { awardOneTimeAction, findProfileIdByEmail } from "@/lib/points";
import { NOT_CHECKED, passedTurnstile } from "@/lib/turnstile";

export type SubscribeResult = { status: "subscribed" } | { status: "error"; message: string };

/**
 * Subscribe an email to the newsletter (website form). A returning email keeps
 * its row; this form is anonymous, so it may only fill in a missing first
 * name, never replace one. When the email matches a member, the one-time
 * newsletter_subscribe points are awarded (never blocks the result).
 */
export async function subscribeToNewsletter(formData: FormData): Promise<SubscribeResult> {
  // Honeypot: the hidden "company" field is invisible to humans — any value
  // means a bot. Swallow silently (report success, write nothing).
  if (String(formData.get("company") ?? "") !== "") return { status: "subscribed" };

  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: "error", message: "Enter a valid email address." };
  const firstName = String(formData.get("first_name") ?? "").trim().slice(0, 100);

  if (!(await passedTurnstile(String(formData.get("turnstile") ?? ""), (await headers()).get("cf-connecting-ip")))) {
    return { status: "error", message: NOT_CHECKED };
  }

  try {
    await subscribe(SERVER, email, firstName);
  } catch (error) {
    console.error("subscribeToNewsletter failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Couldn't subscribe you right now. Try again in a minute." };
  }

  const profileId = await findProfileIdByEmail(email);
  if (profileId) await awardOneTimeAction(profileId, "newsletter_subscribe");
  return { status: "subscribed" };
}
