import { env } from "cloudflare:workers";

/** The answer when somebody's browser didn't pass. */
export const NOT_CHECKED = "We couldn't check your browser. Reload the page and try again.";

/** Asks Cloudflare whether the token of a form is good. Each token works once. */
export async function passedTurnstile(token: string | null | undefined, ip: string | null): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  // A laptop has no network of its own for this, and its site key always passes.
  if (process.env.YRC_BUILD === "local") return true;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token, ...(ip && { remoteip: ip }) }),
      signal: AbortSignal.timeout(8000),
    });
    return ((await response.json()) as { success?: boolean }).success === true;
  } catch (error) {
    console.error("turnstile check failed:", error instanceof Error ? error.message : error);
    return false;
  }
}
