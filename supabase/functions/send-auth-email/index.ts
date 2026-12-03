// Supabase Auth "Send Email" hook → branded React Email via Resend API.
//
// Handles every auth email type (magic link, signup, recovery, email change,
// invite). Requests are verified as Standard Webhooks using the hook secret
// (SEND_EMAIL_HOOK_SECRET, format "v1,whsec_<base64>"); anything unsigned is
// refused, so this function can't be used as an open mail relay.
//
// Secrets (supabase secrets set / dashboard → Edge Functions → secrets):
//   SEND_EMAIL_HOOK_SECRET — from Auth → Hooks → Send Email
//   RESEND_API_KEY         — resend.com API key (sending domain verified)
//
// Deno edge runtime — npm: specifiers, no node_modules.

import React from "npm:react@18.3.1";
import { Webhook } from "npm:standardwebhooks@1.0.0";
import { Resend } from "npm:resend@4.0.0";
import { renderAsync } from "npm:@react-email/components@0.0.22";

import { AuthEmail, copyForType, subjectForType } from "./_templates/auth-email.tsx";

interface HookPayload {
  user: { email: string; new_email?: string };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: string;
    site_url: string;
    token_new?: string;
    token_hash_new?: string;
  };
}

const resend = new Resend(Deno.env.get("RESEND_API_KEY") ?? "");
const hookSecret = (Deno.env.get("SEND_EMAIL_HOOK_SECRET") ?? "").replace(
  /^v1,whsec_/,
  "",
);

const JSON_HEADERS = { "Content-Type": "application/json" };

/** Production origin — the link origin whenever the request names no trusted one. */
const SITE_ORIGIN = "https://yasrise.run";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

/**
 * Origin for the /auth/confirm link: the per-request redirect_to (set by the
 * app from NEXT_PUBLIC_SITE_URL) when it is the production site or local dev,
 * else production. redirect_to is only checked by gotrue against the Auth
 * redirect allow-list, which also holds retired hosts — and the link carries
 * a one-time login token, so it must never point anywhere else. The project
 * Site URL isn't used: it has pointed at localhost and at the *.supabase.co
 * API domain before (links that die: "No API key found in request").
 */
function linkOrigin(redirectTo: string): string {
  try {
    const url = new URL(redirectTo);
    if (url.origin === SITE_ORIGIN || url.origin === "https://www.yasrise.run") {
      return url.origin;
    }
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      return url.origin;
    }
  } catch {
    // empty/invalid (e.g. dashboard-triggered email)
  }
  return SITE_ORIGIN;
}

/** The app's return path: redirect_to is `<origin>/auth/confirm?next=<path>`. */
function nextPath(redirectTo: string): string {
  try {
    return new URL(redirectTo).searchParams.get("next") || "/profile";
  } catch {
    return "/profile";
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ error: "method not allowed" }, 405);
  }

  const rawBody = await req.text();

  let payload: HookPayload;
  try {
    // Inside the try: a missing/malformed secret must still answer JSON.
    payload = new Webhook(hookSecret).verify(rawBody, {
      "webhook-id": req.headers.get("webhook-id") ?? "",
      "webhook-timestamp": req.headers.get("webhook-timestamp") ?? "",
      "webhook-signature": req.headers.get("webhook-signature") ?? "",
    }) as HookPayload;
  } catch {
    return json({ error: "bad signature" }, 401);
  }

  const { user, email_data } = payload;
  const type = email_data.email_action_type;

  // Which address gets which token. gotrue always sends token_hash_new (""
  // when unused), and for email changes its field names are reversed:
  // token_hash_new belongs to the CURRENT address (only with Secure Email
  // Change on), token_hash to the NEW one. Every other type: token_hash →
  // user.email.
  const mails =
    type === "email_change"
      ? [
          { to: user.email, tokenHash: email_data.token_hash_new ?? "" },
          { to: user.new_email ?? "", tokenHash: email_data.token_hash },
        ]
      : [{ to: user.email, tokenHash: email_data.token_hash }];

  // generateLink() fires this hook on every Strava login, addressed to the
  // synthetic strava-<id>@strava.yasrise.run mailbox — undeliverable by
  // design. Skip Resend so we don't rack up bounces (sender reputation).
  // Types without a link (notifications, reauthentication codes) aren't used.
  const deliverable = mails.filter(
    (m) => m.to && m.tokenHash && !m.to.toLowerCase().endsWith("@strava.yasrise.run"),
  );
  if (deliverable.length === 0) {
    return json({ ok: true, skipped: "nothing to deliver" });
  }

  // The Strava login route mints a magic link only to verify it server-side
  // at once (src/app/(auth)/auth/callback/strava/route.ts marks it with
  // `via=strava-login` in redirect_to). Never mail it — members who added a
  // real email would otherwise get a sign-in email on every Strava login.
  if (type === "magiclink" && /[?&]via=strava-login(?:&|$)/.test(email_data.redirect_to ?? "")) {
    return json({ ok: true, skipped: "strava login" });
  }

  const origin = linkOrigin(email_data.redirect_to);
  const next = nextPath(email_data.redirect_to);
  const copy = copyForType(type);

  for (const mail of deliverable) {
    // /auth/confirm handles token_hash + type for every login path.
    const actionUrl =
      `${origin}/auth/confirm` +
      `?token_hash=${encodeURIComponent(mail.tokenHash)}` +
      `&type=${encodeURIComponent(type)}` +
      `&next=${encodeURIComponent(next)}`;

    const html = await renderAsync(
      React.createElement(AuthEmail, { copy, actionUrl }),
    );
    const text = await renderAsync(
      React.createElement(AuthEmail, { copy, actionUrl }),
      { plainText: true },
    );

    const { error } = await resend.emails.send({
      from: "Yas Rise <login@mail.yasrise.run>",
      to: [mail.to],
      subject: subjectForType(type),
      html,
      text,
    });

    if (error) {
      console.error("resend failed:", error);
      return json({ error }, 502);
    }
  }
  return json({ ok: true });
});
