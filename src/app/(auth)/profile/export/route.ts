import { buildMemberExport, exportFileName, type MemberExportInput } from "@/lib/member-account";
import { realEmail } from "@/lib/participants";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" };

function failure(status: number, error: string) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

/**
 * GET /profile/export — "Download my data" on /profile/settings: a JSON file
 * with everything Yas Rise stores about the signed-in member.
 *
 * Reads with the member's own session (RLS: own rows; every query is also
 * filtered to their id, because an admin's session could read everyone's).
 * The service role is used only for the newsletter row, looked up by the
 * member's own real email (members can't read that table). Strava tokens are
 * never included.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return failure(401, "Sign in to download your data.");

  const email = realEmail(user.email);
  const admin = createAdminClient();
  const [profile, registrations, attendance, scores, newsletter, stravaSync, stravaJoins] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "first_name, last_name, city, country, avatar_url, strava_athlete_id, leaderboard_opt_out, created_at, updated_at",
      )
      .eq("id", user.id)
      .maybeSingle(),
    // `*`: the export whitelists fields itself, and it keeps working on both
    // sides of migration 0014 (status / promoted_at / checked_in_by / note).
    supabase
      .from("event_registrations")
      .select("*, events(title, slug, event_date)")
      .eq("profile_id", user.id),
    supabase
      .from("event_attendance")
      .select("*, events(title, slug, event_date)")
      .eq("profile_id", user.id),
    supabase
      .from("score_entries")
      .select("*, events(title, slug, event_date), score_actions(description)")
      .eq("profile_id", user.id),
    email
      ? admin
          .from("newsletter_subscribers")
          .select("email, source, created_at")
          .eq("email", email.toLowerCase())
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    // The Strava join sync (0021): service-role tables, the member's own rows only.
    admin.from("strava_join_sync").select("enabled_at, checked_at").eq("profile_id", user.id).maybeSingle(),
    admin.from("strava_event_joins").select("seen_at, events(title, slug, event_date)").eq("profile_id", user.id),
  ]);

  for (const [what, res] of Object.entries({
    profile,
    registrations,
    attendance,
    scores,
    newsletter,
    stravaSync,
    stravaJoins,
  })) {
    if (res.error) {
      console.error(`profile export: reading ${what} failed:`, res.error.code, res.error.message);
      return failure(500, "Couldn't prepare your data. Try again in a minute.");
    }
  }

  const data = buildMemberExport({
    user,
    profile: profile.data,
    registrations: (registrations.data ?? []) as MemberExportInput["registrations"],
    attendance: (attendance.data ?? []) as MemberExportInput["attendance"],
    scores: (scores.data ?? []) as MemberExportInput["scores"],
    newsletter: newsletter.data,
    stravaJoinSync: stravaSync.data,
    stravaJoinsSeen: (stravaJoins.data ?? []) as MemberExportInput["stravaJoinsSeen"],
  });

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName()}"`,
    },
  });
}
