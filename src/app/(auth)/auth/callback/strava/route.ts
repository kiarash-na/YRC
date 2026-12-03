import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { stravaSessionEmail, syntheticStravaEmail } from "@/lib/member-account";
import { awardOneTimeAction } from "@/lib/points";
import { createAdminClient } from "@/lib/supabase/admin";
import { clearPkceVerifierCookies } from "@/lib/supabase/cookie-policy";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

/** Query marker the send-auth-email hook looks for (keep both in sync). */
const STRAVA_LOGIN_MARKER = "via=strava-login";

interface StravaAthlete {
  id: number;
  firstname?: string | null;
  lastname?: string | null;
  profile?: string | null;
  profile_medium?: string | null;
  city?: string | null;
  country?: string | null;
}

interface StravaTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  scope?: string;
  athlete: StravaAthlete;
}

/**
 * GET /auth/callback/strava?code=…&state=…
 * Exchanges the code for tokens, upserts the auth user + profile + token
 * vault, then hands off to /auth/confirm to establish the session.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const cookieStore = await cookies();
  const savedState = cookieStore.get("strava_oauth_state")?.value;
  const next = safeNext(cookieStore.get("strava_oauth_next")?.value);
  const linkUserId = cookieStore.get("strava_link_user")?.value;
  cookieStore.delete("strava_oauth_state");
  cookieStore.delete("strava_oauth_next");
  cookieStore.delete("strava_link_user");

  if (!code || !state || !savedState || state !== savedState) {
    redirect("/login?error=oauth_state");
  }

  // --- Exchange the code with Strava (no redirect() inside try/catch) ---
  let tokenData: StravaTokenResponse | null = null;
  try {
    const res = await fetch("https://www.strava.com/api/v3/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.STRAVA_CLIENT_ID!,
        client_secret: process.env.STRAVA_CLIENT_SECRET!,
        code,
        grant_type: "authorization_code",
      }),
    });
    if (res.ok) tokenData = (await res.json()) as StravaTokenResponse;
  } catch {
    tokenData = null;
  }
  if (!tokenData?.athlete?.id) {
    redirect("/login?error=exchange");
  }

  const athlete = tokenData.athlete;
  const admin = createAdminClient();

  // --- Link mode: attach the athlete to the already signed-in account ----
  if (linkUserId) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== linkUserId) {
      redirect("/login?error=oauth_state");
    }

    // refuse if this Strava account belongs to a different member (no merging)
    const { data: clash } = await admin
      .from("profiles")
      .select("id")
      .eq("strava_athlete_id", athlete.id)
      .neq("id", user.id)
      .maybeSingle();
    if (clash) {
      redirect(`${next}${next.includes("?") ? "&" : "?"}error=strava_taken`);
    }

    const { data: current } = await admin
      .from("profiles")
      .select("first_name, last_name, avatar_url, city, country")
      .eq("id", user.id)
      .single();

    const { error: linkProfileError } = await admin
      .from("profiles")
      .update({
        strava_athlete_id: athlete.id,
        // fill blanks from Strava; never overwrite what the member set
        first_name: current?.first_name || athlete.firstname || "",
        last_name: current?.last_name || athlete.lastname || "",
        avatar_url: current?.avatar_url ?? athlete.profile ?? athlete.profile_medium ?? null,
        city: current?.city ?? athlete.city ?? null,
        country: current?.country ?? athlete.country ?? null,
      })
      .eq("id", user.id);

    const { error: linkTokenError } = await admin.from("strava_tokens").upsert({
      profile_id: user.id,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      expires_at: new Date(tokenData.expires_at * 1000).toISOString(),
      scope: tokenData.scope ?? "read",
    });

    if (linkProfileError || linkTokenError) {
      redirect(`${next}${next.includes("?") ? "&" : "?"}error=link_failed`);
    }

    // One-time strides for connecting Strava (never throws; never blocks).
    await awardOneTimeAction(user.id, "strava_connect");

    redirect(`${next}${next.includes("?") ? "&" : "?"}linked=strava`);
  }

  // --- Find or create the Supabase auth user ---------------------------
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("strava_athlete_id", athlete.id)
    .maybeSingle();

  let userId = existingProfile?.id as string | undefined;

  // New members get the synthetic placeholder (Strava has no email). An
  // existing member signs in on the account's CURRENT auth email: once they
  // verified a real address (settings → "Email for event updates") the
  // placeholder no longer exists, and a magic link for it would sign up a
  // second, empty account.
  let email = syntheticStravaEmail(athlete.id);
  if (userId) {
    const { data: existing, error: lookupError } = await admin.auth.admin.getUserById(userId);
    const current = lookupError
      ? null
      : stravaSessionEmail(athlete.id, existing.user ?? { email: null });
    if (!current) {
      redirect("/login?error=session");
    }
    email = current;
  }

  let createFailed = false;
  if (!userId) {
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { strava_athlete_id: athlete.id },
    });
    if (error || !created.user) {
      createFailed = true;
    } else {
      userId = created.user.id;
    }
  }
  if (createFailed || !userId) {
    redirect("/login?error=account");
  }

  // --- Upsert profile (fresh Strava data at every login) + token vault --
  const { error: profileError } = await admin.from("profiles").upsert({
    id: userId,
    strava_athlete_id: athlete.id,
    first_name: athlete.firstname ?? "",
    last_name: athlete.lastname ?? "",
    avatar_url: athlete.profile ?? athlete.profile_medium ?? null,
    city: athlete.city ?? null,
    country: athlete.country ?? null,
  });

  const { error: tokenError } = await admin.from("strava_tokens").upsert({
    profile_id: userId,
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token,
    expires_at: new Date(tokenData.expires_at * 1000).toISOString(),
    scope: tokenData.scope ?? "read",
  });

  if (profileError || tokenError) {
    redirect("/login?error=profile");
  }

  // One-time strides for connecting Strava (never throws; never blocks).
  await awardOneTimeAction(userId, "strava_connect");

  // --- Establish the session in THIS browser ------------------------------
  // The minted token_hash is a bearer credential: bouncing it through a
  // /auth/confirm URL would let anyone holding the URL log in as this member
  // from any browser (login CSRF). Verifying the OTP right here in the route
  // handler sets the session cookies on the browser that completed OAuth —
  // the token never appears in a transferable URL (or logs/history).
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    // Marks this as a Strava login (the link is verified right below and never
    // mailed): the send-auth-email hook skips it, so members who added a real
    // email don't get a sign-in email every time they log in with Strava.
    options: { redirectTo: new URL(`/auth/confirm?${STRAVA_LOGIN_MARKER}`, url.origin).toString() },
  });
  if (linkError || !link?.properties?.hashed_token) {
    redirect("/login?error=session");
  }

  const supabase = await createClient();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    token_hash: link.properties.hashed_token,
    type: "magiclink",
  });
  if (verifyError) {
    redirect("/login?error=session");
  }
  // Signed in: drop any PKCE verifiers left by an unused email login link.
  clearPkceVerifierCookies(cookieStore);

  redirect(next);
}
