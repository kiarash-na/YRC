"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";

import { SERVER } from "@/db/access";
import { deleteMember, getLogin, getProfile, memberRegistrations, noteVerifyMails, seats } from "@/db/members";
import { promoteWaitlist } from "@/db/registrations";
import { stravaKeys, type StravaKeys } from "@/db/strava";
import { type ActionResult, GENERIC_ERROR } from "@/lib/action-result";
import { currentMember } from "@/lib/current-member";
import {
  EMAIL_VERIFY_TTL_MS,
  emailVerifyKey,
  normalizeContactEmail,
  renderVerifyEmail,
  signEmailToken,
  verifySendDecision,
} from "@/lib/email-verify";
import { notifyPromotions } from "@/lib/event-emails";
import { berlinToday, holdsAdminSeat, upcomingConfirmedEvents } from "@/lib/member-account";
import { removeSubscriber } from "@/lib/newsletter";
import { realEmail } from "@/lib/participants";
import { mailWorks, resend } from "@/lib/resend";
import { SITE_URL } from "@/lib/site";
import { revokeStrava } from "@/lib/strava-login";
import { NOT_CHECKED, passedTurnstile } from "@/lib/turnstile";

/*
 * Member self-service on /profile/settings. Every action identifies the
 * member from their OWN session and touches only their own records (account,
 * Strava keys, newsletter row) and the waitlist.
 */

const SIGNED_OUT = "You're signed out. Sign in again and retry.";
const DEFAULT_FROM = "Yas Rise <events@mail.yasrise.run>";

function wait(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  const hours = Math.floor(seconds / 3600);
  if (hours < 1) return `${Math.ceil(seconds / 60)} minutes`;
  return hours === 1 ? "an hour" : `${hours} hours`;
}

/**
 * Email a verification link for a contact address. Only for members whose
 * account still has the Strava placeholder email; the link
 * (/profile/email/verify) makes the address their auth email. Rate-limited
 * per member (1 per minute, 5 per 24 hours, kept in their user row).
 */
export async function sendEmailVerification(formData: FormData): Promise<ActionResult> {
  const user = await currentMember();
  if (!user) return { ok: false, error: SIGNED_OUT };
  if (realEmail(user.email)) {
    return { ok: false, error: "Your account already has an email address." };
  }

  const parsed = normalizeContactEmail(formData.get("email"));
  if (!parsed.ok) return { ok: false, error: parsed.error };

  if (!(await passedTurnstile(String(formData.get("turnstile") ?? ""), (await headers()).get("cf-connecting-ip")))) {
    return { ok: false, error: NOT_CHECKED };
  }

  const key = emailVerifyKey();
  if (!key || !(await mailWorks())) {
    console.error("sendEmailVerification: RESEND_API_KEY or the verification key is not set.");
    return {
      ok: false,
      error: "We can't send emails from the website right now. Please try again later, or contact us.",
    };
  }

  const now = Date.now();
  const decision = verifySendDecision((await getLogin(user.as, user.id))?.email_verify_sent_at, now);
  if (!decision.allowed) {
    return {
      ok: false,
      error:
        decision.reason === "cooldown"
          ? `We just sent you a link. Check your inbox, or ask again in ${wait(decision.retryAfterSeconds)}.`
          : `That's a lot of links for one day. Try again in ${wait(decision.retryAfterSeconds)}.`,
    };
  }

  // Count the send before making it: a failing send still uses up a slot.
  try {
    await noteVerifyMails(user.as, decision.history);
  } catch (error) {
    console.error("sendEmailVerification record failed:", error);
    return { ok: false, error: GENERIC_ERROR };
  }

  const token = signEmailToken(
    { userId: user.id, email: parsed.email, expiresAt: now + EMAIL_VERIFY_TTL_MS },
    key,
  );
  const url = `${SITE_URL}/profile/email/verify?token=${encodeURIComponent(token)}`;
  const { subject, html, text } = renderVerifyEmail({ url, email: parsed.email });

  try {
    const { error } = await resend("confirm-address").emails.send({
      from: process.env.EVENT_EMAIL_FROM || DEFAULT_FROM,
      to: parsed.email,
      subject,
      html,
      text,
    });
    if (error) {
      console.error("sendEmailVerification send failed:", error.name, error.message);
      return { ok: false, error: "Couldn't send the email. Check the address and try again in a minute." };
    }
  } catch (error) {
    console.error("sendEmailVerification send threw:", (error as Error).message);
    return { ok: false, error: "Couldn't send the email. Try again in a minute." };
  }

  return {
    ok: true,
    message: `Check your inbox: we sent a link to ${parsed.email}. It works for 24 hours.`,
  };
}

/** Remove the member's newsletter subscription (best effort, never throws). */
async function leaveNewsletter(email: string): Promise<void> {
  try {
    await removeSubscriber(email);
  } catch (error) {
    console.error("deleteMyAccount: newsletter removal failed:", (error as Error).message);
  }
}

/**
 * Delete the signed-in member's account. Refused for admin seat holders (the
 * same broad rule as the admin deleteMember). Removing the user
 * cascades to the profile, Strava tokens, points, registrations and
 * check-ins; afterwards Strava access is revoked, the newsletter subscription
 * removed, freed spots go to the waitlist, and the session cookies are
 * cleared. `confirmation` must be "DELETE".
 */
export async function deleteMyAccount(confirmation: string): Promise<ActionResult> {
  if (typeof confirmation !== "string" || confirmation.trim() !== "DELETE") {
    return { ok: false, error: 'Type "DELETE" to confirm.' };
  }

  const user = await currentMember();
  if (!user) return { ok: false, error: SIGNED_OUT };

  let freed: { id: string }[];
  let keys: StravaKeys | null;
  try {
    const [profile, seatRows, registrations, stored] = await Promise.all([
      getProfile(user.as, user.id),
      seats(SERVER),
      memberRegistrations(user.as, user.id),
      stravaKeys(SERVER, user.id),
    ]);
    if (holdsAdminSeat(seatRows, { athleteId: profile?.strava_athlete_id, email: user.email })) {
      return {
        ok: false,
        error:
          "You hold an admin seat, so this account can't be deleted here. Hand the seat over under Admin → Admins first.",
      };
    }
    freed = upcomingConfirmedEvents(registrations, berlinToday());
    keys = stored;
  } catch (error) {
    console.error("deleteMyAccount: reading failed:", error);
    return { ok: false, error: GENERIC_ERROR };
  }

  try {
    if (!(await deleteMember(user.as, user.id))) throw new Error("no such account");
  } catch (error) {
    console.error("deleteMyAccount failed:", error);
    return { ok: false, error: "Couldn't delete your account. Try again, or contact us." };
  }

  // The account is gone. Everything below is best effort.
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (!name.includes("yrc.session_token")) continue;
    cookieStore.set(name, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax", secure: name.startsWith("__Secure-") });
  }

  const email = realEmail(user.email);
  await Promise.all([keys && revokeStrava(keys), email && leaveNewsletter(email)]);

  for (const event of freed) {
    try {
      await promoteWaitlist(SERVER, event.id);
      await notifyPromotions(event.id);
    } catch (error) {
      console.error("deleteMyAccount: moving the waitlist up failed:", error);
    }
  }

  // Names and points show on the public leaderboards.
  revalidatePath("/");
  revalidatePath("/community");
  revalidatePath("/admin/members");
  return { ok: true, message: "Your account has been deleted.", redirectTo: "/login?deleted=1" };
}
