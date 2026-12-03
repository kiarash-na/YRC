import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { emailVerifyKey, normalizeContactEmail, verifyEmailToken } from "@/lib/email-verify";
import { realEmail } from "@/lib/participants";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** Outcome codes shown by /profile/settings (`?email_error=`). */
type VerifyError = "invalid" | "expired" | "wrong_user" | "already_set" | "taken" | "failed";

function done(error?: VerifyError): never {
  redirect(error ? `/profile/settings?email_error=${error}#email` : "/profile/settings?email=verified#email");
}

/** Whether another account already signs in with `email` (Auth admin API, paged). */
async function emailTakenByOther(admin: SupabaseClient, email: string, userId: string): Promise<boolean> {
  const perPage = 1000;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) return false;
    if (data.users.some((u) => u.id !== userId && u.email?.toLowerCase() === email)) return true;
    if (data.users.length < perPage) return false;
  }
  return false;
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

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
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

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(user.id, {
    email: parsed.email,
    email_confirm: true,
  });
  if (error) {
    // Depending on the Auth version a taken address is a 422 email_exists or
    // a bare 500 (unique index) — look it up before blaming the server.
    const taken =
      error.code === "email_exists" ||
      /already (been )?registered/i.test(error.message) ||
      (await emailTakenByOther(admin, parsed.email, user.id));
    if (!taken) console.error("verify email update failed:", error.status, error.code);
    done(taken ? "taken" : "failed");
  }

  done();
}
