import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { currentMember } from "@/lib/current-member";
import { awardOneTimeAction } from "@/lib/points";
import { safeNext } from "@/lib/safe-next";
import { redirectWith, startSessionFor } from "@/lib/sign-in";
import { exchangeCode, linkStrava, memberOfAthlete } from "@/lib/strava-login";

/**
 * GET /auth/callback/strava?code=…&state=…
 * Exchanges the code for keys, stores member, profile and keys, and then
 * starts the session in the browser that came back from Strava. In link mode
 * the account of the signed-in member gets the Strava number instead.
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

  if (!code || !state || !savedState || state !== savedState) redirect("/login?error=oauth_state");

  const answer = await exchangeCode(code);
  if (!answer) redirect("/login?error=exchange");

  if (linkUserId) {
    const user = await currentMember();
    if (!user || user.id !== linkUserId) redirect("/login?error=oauth_state");
    const back = (query: string) => `${next}${next.includes("?") ? "&" : "?"}${query}`;
    const linked = await linkStrava(user.id, answer);
    if (linked === "taken") redirect(back("error=strava_taken"));
    if (linked === "failed") redirect(back("error=link_failed"));
    await awardOneTimeAction(user.id, "strava_connect");
    redirect(back("linked=strava"));
  }

  const found = await memberOfAthlete(answer);
  if (typeof found === "string") redirect(`/login?error=${found}`);
  await awardOneTimeAction(found.id, "strava_connect");

  const session = await startSessionFor(found.id, request.headers);
  if (!session) redirect("/login?error=session");
  const spent = ["strava_oauth_state", "strava_oauth_next", "strava_link_user"].map((name) => `${name}=; Path=/; Max-Age=0`);
  return redirectWith(next, [...spent, ...session]);
}
