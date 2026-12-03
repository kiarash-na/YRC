"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { Resend } from "resend";

import { type ActionResult, GENERIC_ERROR } from "@/lib/action-result";
import {
  EMAIL_VERIFY_TTL_MS,
  emailVerifyKey,
  normalizeContactEmail,
  renderVerifyEmail,
  signEmailToken,
  verifySendDecision,
} from "@/lib/email-verify";
import { notifyPromotions } from "@/lib/event-emails";
import {
  type AdminSeatRow,
  type RegistrationEventRow,
  berlinToday,
  holdsAdminSeat,
  upcomingConfirmedEvents,
} from "@/lib/member-account";
import { removeSubscriber } from "@/lib/newsletter";
import { realEmail } from "@/lib/participants";
import { SITE_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/*
 * Member self-service on /profile/settings. Every action identifies the
 * member from their OWN session; the service role is used only for their own
 * records (auth user, Strava tokens, newsletter row) and the waitlist.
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
 * per member (1 per minute, 5 per 24 hours, kept in app_metadata).
 */
export async function sendEmailVerification(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };
  if (realEmail(user.email)) {
    return { ok: false, error: "Your account already has an email address." };
  }

  const parsed = normalizeContactEmail(formData.get("email"));
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const key = emailVerifyKey();
  const resendKey = process.env.RESEND_API_KEY;
  if (!key || !resendKey) {
    console.error("sendEmailVerification: RESEND_API_KEY or the verification key is not set.");
    return {
      ok: false,
      error: "We can't send emails from the website right now. Please try again later, or contact us.",
    };
  }

  const now = Date.now();
  const decision = verifySendDecision(user.app_metadata?.email_verify_sent_at, now);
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
  const admin = createAdminClient();
  const { error: recordError } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: { email_verify_sent_at: decision.history },
  });
  if (recordError) {
    console.error("sendEmailVerification record failed:", recordError.status, recordError.code);
    return { ok: false, error: GENERIC_ERROR };
  }

  const token = signEmailToken(
    { userId: user.id, email: parsed.email, expiresAt: now + EMAIL_VERIFY_TTL_MS },
    key,
  );
  const url = `${SITE_URL}/profile/email/verify?token=${encodeURIComponent(token)}`;
  const { subject, html, text } = renderVerifyEmail({ url, email: parsed.email });

  try {
    const { error } = await new Resend(resendKey).emails.send({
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

interface StravaTokenRow {
  access_token: string;
  refresh_token: string;
  expires_at: string;
}

/** Revoke our Strava access (best effort, never throws). */
async function deauthorizeStrava(tokens: StravaTokenRow): Promise<void> {
  try {
    let accessToken = tokens.access_token;
    if (!(Date.parse(tokens.expires_at) > Date.now() + 60_000)) {
      const res = await fetch("https://www.strava.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: process.env.STRAVA_CLIENT_ID,
          client_secret: process.env.STRAVA_CLIENT_SECRET,
          grant_type: "refresh_token",
          refresh_token: tokens.refresh_token,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`token refresh answered ${res.status}`);
      accessToken = ((await res.json()) as { access_token: string }).access_token;
    }
    const res = await fetch("https://www.strava.com/oauth/deauthorize", {
      method: "POST",
      body: new URLSearchParams({ access_token: accessToken }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`deauthorize answered ${res.status}`);
  } catch (error) {
    console.error("deleteMyAccount: Strava deauthorization failed:", (error as Error).message);
  }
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
 * same broad rule as the admin deleteMember). Removing the auth user
 * cascades to the profile, Strava tokens, points, registrations and
 * check-ins; afterwards Strava access is revoked, the newsletter subscription
 * removed, freed spots go to the waitlist, and the session cookies are
 * cleared. `confirmation` must be "DELETE".
 */
export async function deleteMyAccount(confirmation: string): Promise<ActionResult> {
  if (typeof confirmation !== "string" || confirmation.trim() !== "DELETE") {
    return { ok: false, error: 'Type "DELETE" to confirm.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const admin = createAdminClient();
  const [profileRes, seatsRes, registrationsRes, tokensRes] = await Promise.all([
    supabase.from("profiles").select("strava_athlete_id").eq("id", user.id).maybeSingle(),
    admin.from("admins").select("email, strava_athlete_id"),
    supabase
      .from("event_registrations")
      .select("*, events(id, slug, is_past, event_date, end_date)")
      .eq("profile_id", user.id),
    admin
      .from("strava_tokens")
      .select("access_token, refresh_token, expires_at")
      .eq("profile_id", user.id)
      .maybeSingle(),
  ]);
  for (const [what, res] of [
    ["profile", profileRes],
    ["seats", seatsRes],
    ["registrations", registrationsRes],
  ] as const) {
    if (res.error) {
      console.error(`deleteMyAccount: reading ${what} failed:`, res.error.code, res.error.message);
      return { ok: false, error: GENERIC_ERROR };
    }
  }

  const seats = (seatsRes.data ?? []) as AdminSeatRow[];
  if (holdsAdminSeat(seats, { athleteId: profileRes.data?.strava_athlete_id, email: user.email })) {
    return {
      ok: false,
      error:
        "You hold an admin seat, so this account can't be deleted here. Hand the seat over under Admin → Admins first.",
    };
  }

  const freedEvents = upcomingConfirmedEvents(
    (registrationsRes.data ?? []) as RegistrationEventRow[],
    berlinToday(),
  );
  const email = realEmail(user.email);

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error("deleteMyAccount failed:", deleteError.status, deleteError.code);
    return { ok: false, error: "Couldn't delete your account. Try again, or contact us." };
  }

  // The account is gone. Everything below is best effort.
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (/^sb-.+-auth-token/.test(name)) cookieStore.delete(name);
  }

  await Promise.all([
    tokensRes.data ? deauthorizeStrava(tokensRes.data as StravaTokenRow) : undefined,
    email ? leaveNewsletter(email) : undefined,
  ]);

  for (const event of freedEvents) {
    const { error } = await admin.rpc("promote_waitlist", { p_event_id: event.id });
    if (error) {
      console.error("deleteMyAccount: promote_waitlist failed:", error.code, error.message);
    } else {
      await notifyPromotions(event.id);
    }
    revalidatePath(`/events/${event.slug}`);
  }

  // Names and points show on the public leaderboards.
  revalidatePath("/");
  revalidatePath("/community");
  revalidatePath("/admin/members");
  return { ok: true, message: "Your account has been deleted.", redirectTo: "/login?deleted=1" };
}
