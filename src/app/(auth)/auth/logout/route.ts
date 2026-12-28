import { redirect } from "next/navigation";

import { member } from "@/db/access";
import { endSessions } from "@/db/members";
import { endedSession, redirectWith, whoIs } from "@/lib/sign-in";

/**
 * GET /auth/logout — signs the member out on every device and returns to the
 * website.
 *
 * A GET (plain links in the profile page and admin sidebar), so another site
 * could navigate a member here and sign them out everywhere (the session
 * cookies are SameSite=Lax, which top-level navigations carry). Browsers
 * label such requests `Sec-Fetch-Site: cross-site`; those only go home. Our
 * own links send `same-origin`, a typed URL `none`.
 */
export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") redirect("/");
  const { user } = await whoIs(request.headers);
  if (user) await endSessions(member(user.id));
  return redirectWith("/", await endedSession(request.headers));
}
