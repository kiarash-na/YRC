import type { User } from "@supabase/supabase-js";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";

import { E2E_ADMIN, isE2ERequest } from "@/lib/e2e";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface AdminSeat {
  id: string;
  email: string;
  strava_athlete_id: number | null;
}

/**
 * Guard for every admin page and server action: requires a logged-in member
 * holding a seat in the `admins` table. A seat matches by its linked Strava
 * athlete ID, or by the seat email matching the member's confirmed auth email
 * (so a magic-link login with the seat's email is instantly admin; password
 * sessions never match by email) — same rule as the is_admin() database
 * function.
 * Returns a service-role client for the actual work (RLS-bypassing).
 * Memoized per request: the admin layout and its page share one lookup.
 */
export const requireAdmin = cache(async () => {
  // Token-free e2e mode only (gated in src/lib/e2e.ts; never on production).
  if (await isE2ERequest()) {
    return {
      user: { id: E2E_ADMIN.userId, email: E2E_ADMIN.email } as User,
      admin: createAdminClient(),
      seat: { id: E2E_ADMIN.seatId, email: E2E_ADMIN.email, strava_athlete_id: null } satisfies AdminSeat,
    };
  }

  const supabase = await createClient();
  // The session's claims, checked locally against the project's ES256 key
  // (no network call). They name the user up front, so the lookups below
  // run side by side instead of one after another (every admin click waits
  // for this guard).
  const { data: claims } = await supabase.auth.getClaims();
  const sub = typeof claims?.claims.sub === "string" ? claims.claims.sub : null;
  if (!sub) redirect("/login?next=/admin");

  const admin = createAdminClient();
  const [
    {
      data: { user },
    },
    { data: profile },
    // At most 3 rows by design — fetch all seats and match locally instead of
    // building an .or() filter string around user email text.
    { data: seats },
  ] = await Promise.all([
    // Still asked of Supabase Auth: a signed-out or deleted user fails here.
    supabase.auth.getUser(),
    admin.from("profiles").select("strava_athlete_id").eq("id", sub).single(),
    admin.from("admins").select("id, email, strava_athlete_id"),
  ]);

  if (!user || user.id !== sub) redirect("/login?next=/admin");

  const athleteId: number | null = profile?.strava_athlete_id ?? null;

  // The seat-email match needs a confirmed address and a session that did not
  // start with a password. The site never signs anyone in with a password
  // (Strava + magic link only), but Supabase Auth's public /signup endpoint
  // still takes one: whoever knows a seat's email can pre-register it with
  // their own password, and that password survives the owner later clicking
  // the "confirm your account" email — the email match would then hand them
  // the seat. Same rule as is_admin() (migration 0015). Fails closed.
  const passwordSession =
    !claims ||
    (claims.claims.amr ?? []).some(
      (entry) => (typeof entry === "string" ? entry : entry.method) === "password",
    );
  const email =
    user.email_confirmed_at && !passwordSession ? user.email?.toLowerCase() : undefined;
  const seat = ((seats ?? []) as AdminSeat[]).find(
    (s) =>
      (athleteId !== null && s.strava_athlete_id === athleteId) ||
      (email !== undefined && s.email.toLowerCase() === email),
  );

  if (!seat) notFound();

  return { user, admin, seat };
});
