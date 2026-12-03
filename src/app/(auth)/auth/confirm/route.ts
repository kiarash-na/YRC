import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { safeNext } from "@/lib/safe-next";
import { clearPkceVerifierCookies } from "@/lib/supabase/cookie-policy";
import { createClient } from "@/lib/supabase/server";

type EmailOtpType = "magiclink" | "signup" | "invite" | "recovery" | "email_change" | "email";

/**
 * GET /auth/confirm — establishes the session for email-originated links:
 *   ?code=…                         → PKCE exchange (magic-link emails)
 *   ?token_hash=…&type=…            → OTP verify (emails; may be opened on
 *                                     another device — possession of the
 *                                     inbox is the auth factor)
 * The Strava login handoff does NOT pass through here: the callback verifies
 * the minted OTP server-side so no bearer token ever rides a URL.
 * Cookie writes are allowed here because this is a Route Handler.
 * After a sign-in the PKCE verifier cookies are deleted (/terms#cookies).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = (url.searchParams.get("type") ?? "magiclink") as EmailOtpType;
  const next = safeNext(url.searchParams.get("next"));

  let verified = false;
  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verified = !error;
  } else if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    verified = !error;
  }

  // Signed in: the PKCE verifiers (email login links) have done their job.
  if (verified) clearPkceVerifierCookies(await cookies());

  redirect(verified ? next : "/login?error=confirm");
}
