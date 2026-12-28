import { cache } from "react";
import { notFound, redirect } from "next/navigation";

import { SERVER, type Admin } from "@/db/access";
import { seatOf } from "@/db/members";
import { currentMember } from "@/lib/current-member";
import { E2E_ADMIN, isE2ERequest } from "@/lib/e2e";

export interface AdminSeat {
  id: string;
  email: string;
  strava_athlete_id: number | null;
}

export interface AdminContext {
  user: { id: string; email: string };
  /** What the functions in src/db/ want to see. */
  admin: Admin;
  seat: AdminSeat;
}

/**
 * Guard for every admin page and server action: a signed-in member holding a
 * seat in `admins`, by linked Strava number or by confirmed address (the rule
 * is in `seatOf`, src/db/members.ts). Asked once per request: the admin layout
 * and its page share one lookup.
 */
export const requireAdmin = cache(async (): Promise<AdminContext> => {
  // Token-free e2e mode only (gated in src/lib/e2e.ts; never on production).
  if (await isE2ERequest()) {
    return {
      user: { id: E2E_ADMIN.userId, email: E2E_ADMIN.email },
      admin: { kind: "admin", id: E2E_ADMIN.userId },
      seat: { id: E2E_ADMIN.seatId, email: E2E_ADMIN.email, strava_athlete_id: null },
    };
  }

  const user = await currentMember();
  // The proxy already sent visitors to the login page, with the way back.
  if (!user) redirect("/login?next=/admin");
  const seat = await seatOf(SERVER, user.id);
  if (!seat) notFound();
  return { user: { id: user.id, email: user.email }, admin: { kind: "admin", id: user.id }, seat };
});
