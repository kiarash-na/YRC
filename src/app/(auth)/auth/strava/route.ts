import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isOn } from "@/db/switches";
import { currentMember } from "@/lib/current-member";
import { safeNext } from "@/lib/safe-next";
import { STRAVA_AUTHORIZE_URL } from "@/lib/strava-api";

/**
 * GET /auth/strava?next=/checkin/<token>
 * Starts the Strava OAuth flow: stores CSRF state + return path in cookies,
 * then redirects to Strava's authorize page. Scope `read` = identity only.
 *
 * With ?mode=link (from the profile page) the caller must be logged in; the
 * callback then links the Strava athlete to the existing account instead of
 * creating/logging-in a synthetic-email user.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const isHttps = url.protocol === "https:";
  const linkMode = url.searchParams.get("mode") === "link";

  // Switched off, or no keys yet: nobody is sent to Strava.
  const clientId = process.env.STRAVA_CLIENT_ID;
  if (!clientId || !(await isOn("strava"))) redirect("/login?error=exchange");

  const cookieStore = await cookies();
  const cookieOptions = {
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax" as const,
    maxAge: 600,
    path: "/",
  };

  if (linkMode) {
    const user = await currentMember();
    if (!user) redirect("/login?next=/profile");
    cookieStore.set("strava_link_user", user.id, cookieOptions);
  } else {
    // A link attempt abandoned within the last 10 minutes must not turn this
    // login into "attach this Strava account to whoever is signed in".
    cookieStore.delete("strava_link_user");
  }

  const state = randomBytes(16).toString("hex");
  cookieStore.set("strava_oauth_state", state, cookieOptions);
  cookieStore.set("strava_oauth_next", safeNext(url.searchParams.get("next")), cookieOptions);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${url.origin}/auth/callback/strava`,
    response_type: "code",
    approval_prompt: "auto",
    scope: "read",
    state,
  });

  redirect(`${STRAVA_AUTHORIZE_URL}?${params.toString()}`);
}
