import { safeNext } from "@/lib/safe-next";
import { openLoginLink, redirectWith } from "@/lib/sign-in";

/**
 * GET /auth/confirm?token_hash=…&type=…&next=… — the link of the login mail.
 * It works once, for an hour, and on any device: whoever reads the inbox may
 * sign in. The Strava sign-in does not pass through here, so no key to an
 * account ever stands in an address there.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token_hash");
  const cookies = token ? await openLoginLink(token, request.headers) : null;
  return cookies ? redirectWith(safeNext(url.searchParams.get("next")), cookies) : redirectWith("/login?error=confirm", []);
}
