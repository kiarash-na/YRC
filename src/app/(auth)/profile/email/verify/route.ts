import { redirect } from "next/navigation";

import { SERVER } from "@/db/access";
import { setContactEmail } from "@/db/members";
import { currentMember } from "@/lib/current-member";
import { emailVerifyKey, normalizeContactEmail, verifyEmailToken } from "@/lib/email-verify";
import { realEmail } from "@/lib/participants";

/** Outcome codes shown by /profile/settings (`?email_error=`). */
type VerifyError = "invalid" | "expired" | "wrong_user" | "already_set" | "taken" | "failed";

function done(error?: VerifyError): never {
  redirect(error ? `/profile/settings?email_error=${error}#email` : "/profile/settings?email=verified#email");
}

/**
 * GET /profile/email/verify?token=… — the link from the "Email for event
 * updates" email (src/lib/actions/account.ts). Requires the SAME signed-in
 * member the link was sent to (the proxy sends signed-out visitors to /login
 * and back here), checks the signature and the 24-hour expiry, then makes
 * the address the account's auth email (confirmed): event emails go there
 * and the member can sign in with it too. Only replaces a Strava
 * placeholder — an account that already has a real email keeps it.
 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";

  const user = await currentMember();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/profile/email/verify?token=${encodeURIComponent(token)}`)}`);
  }

  const key = emailVerifyKey();
  if (!key) done("failed");

  const check = verifyEmailToken(token, { userId: user.id }, key);
  if (!check.ok) {
    done(check.reason === "expired" ? "expired" : check.reason === "wrong_user" ? "wrong_user" : "invalid");
  }
  // Signed by us, but re-check the address all the same (defence in depth).
  const parsed = normalizeContactEmail(check.email);
  if (!parsed.ok) done("invalid");

  const current = realEmail(user.email);
  if (current) done(current.toLowerCase() === parsed.email ? undefined : "already_set");

  let outcome: Awaited<ReturnType<typeof setContactEmail>> | "failed";
  try {
    outcome = await setContactEmail(SERVER, user.id, parsed.email);
  } catch (error) {
    console.error("verify email update failed:", error);
    outcome = "failed";
  }
  if (outcome !== "ok") done(outcome);

  done();
}
