import { cronAuthorized } from "@/app/api/cron/cron-auth";
import { runStravaJoinSweep } from "@/lib/strava-sync";
import { createAdminClient } from "@/lib/supabase/admin";

// Always run on request (never cached or prerendered).
export const dynamic = "force-dynamic";
// A sweep is at most ~60 Strava calls of up to 8 s each, usually a handful.
export const maxDuration = 60;

const NO_STORE = { "cache-control": "no-store" };

/**
 * Accepts the Vercel cron secret, or the database job's own secret (vault
 * 'strava_joins_cron', checked inside the database so it never leaves it).
 */
async function authorized(header: string | null): Promise<boolean> {
  if (cronAuthorized(header, process.env.CRON_SECRET)) return true;
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (token.length < 32 || token.length > 200) return false;
  const { data, error } = await createAdminClient().rpc("strava_joins_cron_ok", { p_token: token });
  if (error) console.error("strava-joins cron: secret check failed:", error.code, error.message);
  return data === true;
}

/**
 * POST /api/cron/strava-joins — called twice a day by the database's
 * pg_cron job `yrc-strava-joins` (migrations 0021/0022, through pg_net) while
 * someone has the Strava sync on and an upcoming event links a Strava club
 * event. Checks the members who are due and applies their joins
 * (src/lib/strava-sync.ts). Answers counts only.
 */
async function handle(request: Request) {
  if (!(await authorized(request.headers.get("authorization")))) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  try {
    const summary = await runStravaJoinSweep();
    console.info("strava-joins cron:", JSON.stringify(summary));
    return Response.json({ ok: true, ...summary }, { headers: NO_STORE });
  } catch (error) {
    console.error("strava-joins cron failed:", error);
    return Response.json({ ok: false, error: "The job failed. See the logs." }, { status: 500, headers: NO_STORE });
  }
}

export const POST = handle;
export const GET = handle;
