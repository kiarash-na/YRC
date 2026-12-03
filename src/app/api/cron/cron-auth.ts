import { createHash, timingSafeEqual } from "node:crypto";

/** Shorter secrets are refused outright (fail closed). */
export const MIN_CRON_SECRET_LENGTH = 16;

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Vercel Cron calls the job with `Authorization: Bearer <CRON_SECRET>`.
 * Fails closed: no secret configured (or a too-short one) admits nobody.
 * Constant-time over fixed-length digests, so neither the secret's length
 * nor its prefix leaks through timing.
 */
export function cronAuthorized(header: string | null | undefined, secret: string | undefined): boolean {
  if (!secret || secret.length < MIN_CRON_SECRET_LENGTH || !header) return false;
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
