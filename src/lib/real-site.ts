/** The one address of the real site. */
export const REAL_HOST = "yasrise.run";

/**
 * The site is the real one only in a build of `main` and on its own host.
 * Everything else (the test version, workers.dev, a laptop) stays out of
 * search engines.
 */
export function isRealSite(hostname: string, build = process.env.YRC_BUILD): boolean {
  return build === "main" && hostname === REAL_HOST;
}
