import { REAL_HOST } from "@/lib/real-site";

/**
 * Whether this build is the real site (a build of `main`). Pages are cached
 * without their host, so they only know the build; the Worker's entry adds
 * `noindex` for every host but yasrise.run (worker/for-host.ts).
 */
export const IS_PRODUCTION_SITE = process.env.YRC_BUILD === "main";

/** Public origin for links in mails, QR codes, feeds and share tags, no trailing slash. Server only. */
export const SITE_URL = (
  IS_PRODUCTION_SITE ? `https://${REAL_HOST}` : process.env.TEST_SITE_URL || "http://localhost:3000"
).replace(/\/$/, "");
