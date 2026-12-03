import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import { IS_PRODUCTION_SITE } from "@/lib/site";

/**
 * Token-free end-to-end test mode (see e2e/README.md).
 *
 * Active only when ALL of these hold:
 *  - YRC_E2E=1 and YRC_E2E_SECRET (≥ 24 chars) are set on the server,
 *  - this is not the production site (Vercel production / yasrise.run),
 *  - this is not a Vercel deployment at all (previews included — they share
 *    the production database, and the local default secret is public),
 *  - the request carries the cookie `yrc-e2e=<YRC_E2E_SECRET>`.
 *
 * Then the admin guard admits a fixed test admin, and the Agent runs on a
 * scripted mock model with in-memory fixture tools — no database writes,
 * no model tokens. Never set these variables on a deployed environment.
 */
export const E2E_COOKIE = "yrc-e2e";

export function e2eConfigured(): boolean {
  return (
    process.env.YRC_E2E === "1" &&
    (process.env.YRC_E2E_SECRET?.length ?? 0) >= 24 &&
    !IS_PRODUCTION_SITE &&
    !process.env.VERCEL &&
    process.env.VERCEL_ENV !== "production"
  );
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Whether a `yrc-e2e` cookie value admits a request. Constant-time over
 * fixed-length digests: no length leak, and no timingSafeEqual() throw on
 * multi-byte input (same string length, different byte length).
 */
export function e2eCookieValid(value: string | undefined): boolean {
  if (!e2eConfigured() || !value) return false;
  return timingSafeEqual(digest(value), digest(process.env.YRC_E2E_SECRET!));
}

export async function isE2ERequest(): Promise<boolean> {
  if (!e2eConfigured()) return false;
  return e2eCookieValid((await cookies()).get(E2E_COOKIE)?.value);
}

/** The fixed identity the admin guard returns in test mode. */
export const E2E_ADMIN = {
  userId: "00000000-0000-4000-8000-0000000e2e00",
  email: "e2e-admin@example.test",
  seatId: "00000000-0000-4000-8000-0000000e2e01",
};
