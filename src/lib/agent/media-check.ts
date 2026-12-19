import "server-only";

import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";

/**
 * Which of these ImageKit paths don't exist (ImageKit answers 404), so a
 * made-up cover or gallery path goes back to the model instead of becoming
 * a broken image on the page. Anything else (slow, offline, 5xx) passes:
 * the check only stops paths that are certainly wrong.
 */
export async function missingMedia(paths: readonly string[]): Promise<string[]> {
  const base = IMAGEKIT_URL_ENDPOINT.replace(/\/+$/, "");
  const unique = [...new Set(paths.filter(Boolean))];
  if (!base || unique.length === 0) return [];
  const missing = await Promise.all(
    unique.map(async (path) => {
      try {
        const res = await fetch(`${base}${path.replace(/[ ?#]/g, encodeURIComponent)}`, {
          method: "HEAD",
          signal: AbortSignal.timeout(8_000),
        });
        return res.status === 404 ? path : null;
      } catch {
        return null;
      }
    }),
  );
  return missing.filter((p): p is string => p != null);
}
