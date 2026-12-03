import { describe, expect, it } from "vitest";

import {
  EMAIL_VERIFY_TTL_MS,
  VERIFY_SEND_COOLDOWN_MS,
  VERIFY_SEND_DAILY_LIMIT,
  emailVerifyKey,
  normalizeContactEmail,
  renderVerifyEmail,
  signEmailToken,
  verifyEmailToken,
  verifySendDecision,
} from "@/lib/email-verify";

const KEY = Buffer.from("test-key-0123456789-abcdefghijklmnop");
const USER = "6f1c2a4e-8b7d-4c3e-9a10-1234567890ab";
const OTHER = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = Date.parse("2026-12-03T10:00:00Z");

const sign = (email = "runner@example.com", expiresAt = NOW + EMAIL_VERIFY_TTL_MS, userId = USER) =>
  signEmailToken({ userId, email, expiresAt }, KEY);

describe("email verification token", () => {
  it("round-trips for the same member before expiry", () => {
    const token = sign();
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(verifyEmailToken(token, { userId: USER, now: NOW }, KEY)).toEqual({
      ok: true,
      email: "runner@example.com",
      expiresAt: NOW + EMAIL_VERIFY_TTL_MS,
    });
  });

  it("keeps addresses that contain a pipe intact", () => {
    const check = verifyEmailToken(sign("a|b@example.com"), { userId: USER, now: NOW }, KEY);
    expect(check).toMatchObject({ ok: true, email: "a|b@example.com" });
  });

  it("works until the expiry instant, not after", () => {
    const token = sign("runner@example.com", NOW + 1000);
    expect(verifyEmailToken(token, { userId: USER, now: NOW + 1000 }, KEY).ok).toBe(true);
    expect(verifyEmailToken(token, { userId: USER, now: NOW + 1001 }, KEY)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("refuses a link sent to another member", () => {
    expect(verifyEmailToken(sign(), { userId: OTHER, now: NOW }, KEY)).toEqual({
      ok: false,
      reason: "wrong_user",
    });
  });

  it("refuses a tampered payload or signature", () => {
    const [payload, signature] = sign().split(".");
    const forged = Buffer.from(`${USER}|attacker@example.com|${NOW + EMAIL_VERIFY_TTL_MS}`).toString(
      "base64url",
    );
    expect(verifyEmailToken(`${forged}.${signature}`, { userId: USER, now: NOW }, KEY)).toEqual({
      ok: false,
      reason: "bad_signature",
    });
    const flipped = signature.slice(0, -2) + (signature.endsWith("AA") ? "BB" : "AA");
    expect(verifyEmailToken(`${payload}.${flipped}`, { userId: USER, now: NOW }, KEY).ok).toBe(false);
    // Extended expiry with the old signature.
    const later = Buffer.from(`${USER}|runner@example.com|${NOW + 10 * EMAIL_VERIFY_TTL_MS}`).toString(
      "base64url",
    );
    expect(verifyEmailToken(`${later}.${signature}`, { userId: USER, now: NOW }, KEY)).toMatchObject({
      ok: false,
      reason: "bad_signature",
    });
  });

  it("refuses a token signed with another key", () => {
    const token = signEmailToken(
      { userId: USER, email: "runner@example.com", expiresAt: NOW + 1000 },
      Buffer.from("another-key"),
    );
    expect(verifyEmailToken(token, { userId: USER, now: NOW }, KEY)).toMatchObject({
      reason: "bad_signature",
    });
  });

  it("refuses malformed input", () => {
    for (const token of [undefined, null, 42, "", "abc", "a.b.c", "!!.??", "x".repeat(3000)]) {
      expect(verifyEmailToken(token, { userId: USER, now: NOW }, KEY)).toMatchObject({ ok: false });
    }
    // Correctly signed but not a userId|email|expiry message.
    const message = "not-a-uuid|runner@example.com|123";
    const odd = signEmailToken({ userId: "not-a-uuid", email: "runner@example.com", expiresAt: 123 }, KEY);
    expect(Buffer.from(odd.split(".")[0], "base64url").toString()).toBe(message);
    expect(verifyEmailToken(odd, { userId: "not-a-uuid", now: 0 }, KEY)).toEqual({
      ok: false,
      reason: "malformed",
    });
  });
});

describe("emailVerifyKey", () => {
  it("prefers EMAIL_VERIFY_SECRET", () => {
    expect(emailVerifyKey({ EMAIL_VERIFY_SECRET: "s3cret", SUPABASE_SERVICE_ROLE_KEY: "srk" })?.toString()).toBe(
      "s3cret",
    );
  });
  it("derives a stable key from the service-role key, never the key itself", () => {
    const a = emailVerifyKey({ SUPABASE_SERVICE_ROLE_KEY: "srk" });
    const b = emailVerifyKey({ SUPABASE_SERVICE_ROLE_KEY: "srk", EMAIL_VERIFY_SECRET: "  " });
    expect(a).not.toBeNull();
    expect(a?.equals(b!)).toBe(true);
    expect(a?.toString()).not.toContain("srk");
    expect(a?.equals(emailVerifyKey({ SUPABASE_SERVICE_ROLE_KEY: "other" })!)).toBe(false);
  });
  it("is null when nothing is configured", () => {
    expect(emailVerifyKey({})).toBeNull();
  });
});

describe("normalizeContactEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeContactEmail("  Runner.Name+YRC@Example.COM ")).toEqual({
      ok: true,
      email: "runner.name+yrc@example.com",
    });
  });
  it("refuses missing, malformed and oversized addresses", () => {
    for (const value of [undefined, null, 5, "", "   ", "runner", "runner@", "@example.com", "a b@example.com", "runner@example", "runner@-example.com", "<x>@example.com"]) {
      expect(normalizeContactEmail(value).ok).toBe(false);
    }
    const long = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(63)}.com`;
    expect(long.length).toBeGreaterThan(254);
    expect(normalizeContactEmail(long)).toEqual({ ok: false, error: "That email address is too long." });
  });
  it("refuses the Strava placeholder domain", () => {
    expect(normalizeContactEmail("strava-123@strava.yasrise.run").ok).toBe(false);
    expect(normalizeContactEmail("Someone@STRAVA.yasrise.run").ok).toBe(false);
    expect(normalizeContactEmail("someone@yasrise.run").ok).toBe(true);
  });
});

describe("verifySendDecision", () => {
  const iso = (ms: number) => new Date(ms).toISOString();

  it("allows the first send and records it", () => {
    expect(verifySendDecision(undefined, NOW)).toEqual({ allowed: true, history: [iso(NOW)] });
  });

  it("enforces a cooldown between sends", () => {
    const decision = verifySendDecision([iso(NOW - 15_000)], NOW);
    expect(decision).toEqual({ allowed: false, reason: "cooldown", retryAfterSeconds: 45 });
    expect(verifySendDecision([iso(NOW - VERIFY_SEND_COOLDOWN_MS)], NOW).allowed).toBe(true);
  });

  it("caps sends per 24 hours and says when the oldest one expires", () => {
    const sends = Array.from({ length: VERIFY_SEND_DAILY_LIMIT }, (_, i) => iso(NOW - (i + 1) * 3_600_000));
    expect(verifySendDecision(sends, NOW)).toEqual({
      allowed: false,
      reason: "daily_limit",
      retryAfterSeconds: 19 * 3600,
    });
    // Older than 24 hours no longer counts, and is dropped from the history.
    const stale = [...sends.slice(0, VERIFY_SEND_DAILY_LIMIT - 1), iso(NOW - 25 * 3_600_000)];
    const allowed = verifySendDecision(stale, NOW);
    expect(allowed).toMatchObject({ allowed: true });
    expect(allowed.allowed && allowed.history).toHaveLength(VERIFY_SEND_DAILY_LIMIT);
  });

  it("ignores junk and accepts a single timestamp", () => {
    expect(verifySendDecision(["nope", 12, null], NOW)).toEqual({ allowed: true, history: [iso(NOW)] });
    expect(verifySendDecision(iso(NOW - 5_000), NOW)).toMatchObject({ allowed: false, reason: "cooldown" });
  });

  it("treats future timestamps (clock skew) as now", () => {
    expect(verifySendDecision([iso(NOW + 3_600_000)], NOW)).toEqual({
      allowed: false,
      reason: "cooldown",
      retryAfterSeconds: 60,
    });
  });
});

describe("renderVerifyEmail", () => {
  it("links the verify URL and escapes the address", () => {
    const url = "https://yasrise.run/profile/email/verify?token=abc.def&x=1";
    const mail = renderVerifyEmail({ url, email: 'a"<b>@example.com' });
    expect(mail.subject).toMatch(/confirm/i);
    expect(mail.html).toContain('href="https://yasrise.run/profile/email/verify?token=abc.def&amp;x=1"');
    expect(mail.html).not.toContain("<b>@");
    expect(mail.text).toContain(url);
  });
});
