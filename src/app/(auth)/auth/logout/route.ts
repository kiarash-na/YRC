import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

/**
 * GET /auth/logout — signs the member out and returns to the website.
 *
 * A GET (plain links in the profile page and admin sidebar), so another site
 * could navigate a member here and sign them out everywhere (the session
 * cookies are SameSite=Lax, which top-level navigations carry). Browsers
 * label such requests `Sec-Fetch-Site: cross-site`; those only go home. Our
 * own links send `same-origin`, a typed URL `none`.
 */
export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "cross-site") {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
