import { createHmac, timingSafeEqual } from "node:crypto";

import { SYNTHETIC_EMAIL_RE } from "@/lib/participants";

/*
 * Contact email for Strava-only members (their auth email is the
 * strava-<id>@strava.yasrise.run placeholder). The member types an address on
 * /profile/settings, we email a signed link to /profile/email/verify, and the
 * route makes that address the account's auth email — so they get event
 * emails and can also sign in by email.
 *
 * Pure helpers (no Next / Supabase imports) so they are unit-tested in
 * tests/email-verify.test.ts. Server-side use only: the key comes from
 * server env vars.
 */

/** How long a verification link works. */
export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
/** Minimum gap between two verification emails for one member. */
export const VERIFY_SEND_COOLDOWN_MS = 60 * 1000;
/** Verification emails per member in any 24 hours. */
export const VERIFY_SEND_DAILY_LIMIT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

export const MAX_EMAIL_LENGTH = 254;

// The WHATWG "valid email address" pattern — the same check Supabase Auth
// runs on update — plus a dot in the domain. Anything we send a link to must
// also be accepted when the link is opened.
const EMAIL_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export type NormalizedEmail = { ok: true; email: string } | { ok: false; error: string };

/** Trim + lowercase + validate an address a member typed. */
export function normalizeContactEmail(input: unknown): NormalizedEmail {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (!email) return { ok: false, error: "Enter your email address." };
  if (email.length > MAX_EMAIL_LENGTH) return { ok: false, error: "That email address is too long." };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (SYNTHETIC_EMAIL_RE.test(email)) {
    return { ok: false, error: "Use your own email address, not the Strava placeholder." };
  }
  return { ok: true, email };
}

/**
 * The HMAC key: EMAIL_VERIFY_SECRET, or — when unset — a key derived from the
 * service-role key (server-only; a fixed label keeps it distinct from any
 * other use of that key). Null when neither is configured.
 */
export function emailVerifyKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const secret = env.EMAIL_VERIFY_SECRET?.trim();
  if (secret) return Buffer.from(secret, "utf8");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) return null;
  return createHmac("sha256", serviceKey).update("yrc:email-verify-key:v1").digest();
}

export interface EmailTokenPayload {
  userId: string;
  email: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

const mac = (key: Buffer, message: string) => createHmac("sha256", key).update(message).digest();

/** `base64url(userId|email|expiresAt).base64url(HMAC-SHA256 of that string)`. */
export function signEmailToken({ userId, email, expiresAt }: EmailTokenPayload, key: Buffer): string {
  const message = `${userId}|${email}|${Math.trunc(expiresAt)}`;
  return `${Buffer.from(message, "utf8").toString("base64url")}.${mac(key, message).toString("base64url")}`;
}

export type EmailTokenCheck =
  | { ok: true; email: string; expiresAt: number }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "wrong_user" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;

/**
 * Check a token for the signed-in member `userId`: signature first (constant
 * time), then that it was issued to this member, then expiry.
 */
export function verifyEmailToken(
  token: unknown,
  { userId, now = Date.now() }: { userId: string; now?: number },
  key: Buffer,
): EmailTokenCheck {
  if (typeof token !== "string" || token.length > 2048) return { ok: false, reason: "malformed" };
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra !== undefined) return { ok: false, reason: "malformed" };
  if (!B64URL_RE.test(encoded) || !B64URL_RE.test(signature)) return { ok: false, reason: "malformed" };

  const message = Buffer.from(encoded, "base64url").toString("utf8");
  const given = Buffer.from(signature, "base64url");
  const expected = mac(key, message);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "bad_signature" };
  }

  // userId is a UUID (no "|") and expiresAt digits, so the email is whatever
  // sits between the first and the last "|" (an address may contain one).
  const first = message.indexOf("|");
  const last = message.lastIndexOf("|");
  if (first <= 0 || last <= first) return { ok: false, reason: "malformed" };
  const tokenUser = message.slice(0, first);
  const email = message.slice(first + 1, last);
  const expiresRaw = message.slice(last + 1);
  if (!UUID_RE.test(tokenUser) || !/^\d{1,16}$/.test(expiresRaw) || !email) {
    return { ok: false, reason: "malformed" };
  }

  if (tokenUser.toLowerCase() !== userId.toLowerCase()) return { ok: false, reason: "wrong_user" };
  const expiresAt = Number(expiresRaw);
  if (now > expiresAt) return { ok: false, reason: "expired" };
  return { ok: true, email, expiresAt };
}

export type SendDecision =
  | { allowed: true; history: string[] }
  | { allowed: false; reason: "cooldown" | "daily_limit"; retryAfterSeconds: number };

/**
 * Rate limit for verification emails. `previous` is what the member's
 * app_metadata.email_verify_sent_at holds (ISO timestamps of earlier sends;
 * anything unreadable is ignored). Allowed → `history` is the value to store
 * back (the last 24 hours plus this send).
 */
export function verifySendDecision(previous: unknown, now: number): SendDecision {
  const raw = Array.isArray(previous) ? previous : previous == null ? [] : [previous];
  const times = raw
    .map((value) => (typeof value === "string" ? Date.parse(value) : Number.NaN))
    .filter((time) => Number.isFinite(time) && time > now - DAY_MS)
    // A clock that ran ahead must not lock the member out for longer.
    .map((time) => Math.min(time, now))
    .sort((a, b) => a - b);

  const latest = times.at(-1);
  if (latest !== undefined && now - latest < VERIFY_SEND_COOLDOWN_MS) {
    return {
      allowed: false,
      reason: "cooldown",
      retryAfterSeconds: Math.max(1, Math.ceil((latest + VERIFY_SEND_COOLDOWN_MS - now) / 1000)),
    };
  }
  if (times.length >= VERIFY_SEND_DAILY_LIMIT) {
    const oldest = times[times.length - VERIFY_SEND_DAILY_LIMIT];
    return {
      allowed: false,
      reason: "daily_limit",
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + DAY_MS - now) / 1000)),
    };
  }
  return {
    allowed: true,
    history: [...times, now].map((time) => new Date(time).toISOString()),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** The verification email (branded like the newsletter, without its footer). */
export function renderVerifyEmail({ url, email }: { url: string; email: string }) {
  const subject = "Confirm your email for Yas Rise";
  const href = escapeHtml(url);
  const text = [
    "Hi from Yas Rise,",
    "",
    `Confirm ${email} as the email address of your Yas Rise account:`,
    url,
    "",
    "The link works for 24 hours. If yasrise.run asks you to sign in, use the same account (Strava).",
    "We'll use this address for event updates, and you can sign in with it too.",
    "",
    "Didn't ask for this? Ignore this email — nothing changes.",
  ].join("\n");
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f5f5f5;font-family:Poppins,Helvetica,Arial,sans-serif;color:#171717">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e5e5e5;border-radius:3px">
<tr><td style="border-top:4px solid #ffcc04;padding:28px 32px 8px">
<p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.3em;text-transform:uppercase;color:#737373">Yas Rise Community</p>
</td></tr>
<tr><td style="padding:16px 32px 24px;font-size:16px;line-height:1.625">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">Confirm your email</h1>
<p style="margin:0 0 18px">Confirm <strong>${escapeHtml(email)}</strong> as the email address of your Yas Rise account. We'll use it for event updates, and you can sign in with it too.</p>
<p style="margin:0 0 22px"><a href="${href}" style="display:inline-block;background:#171717;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:6px">Confirm my email</a></p>
<p style="margin:0 0 18px;font-size:14px;color:#737373">The link works for 24 hours. If yasrise.run asks you to sign in, use the same account (Strava). If the button doesn't work, copy this address into your browser:<br><a href="${href}" style="color:#171717;word-break:break-all">${href}</a></p>
</td></tr>
<tr><td style="padding:0 32px 28px;font-size:12px;line-height:1.5;color:#737373">
Didn't ask for this? Ignore this email — nothing changes.<br>
Run together. Grow together. · <a href="https://yasrise.run" style="color:#737373">yasrise.run</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
  return { subject, html, text };
}
