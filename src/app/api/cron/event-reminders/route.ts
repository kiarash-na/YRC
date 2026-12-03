import { cronAuthorized } from "@/app/api/cron/cron-auth";
import { runEventEmailCron } from "@/lib/event-emails";

// Always run on request (never cached or prerendered).
export const dynamic = "force-dynamic";
// Promotions + reminders: a few Resend batches and DB round trips.
export const maxDuration = 60;

const NO_STORE = { "cache-control": "no-store" };

/**
 * GET /api/cron/event-reminders — the daily event-email job (vercel.json,
 * 16:00 UTC = 17:00/18:00 Berlin): fill free spots from waitlists, email
 * everyone who got in, then send the reminders for tomorrow's events.
 * Vercel Cron authenticates with `Authorization: Bearer $CRON_SECRET`;
 * without a matching secret (or with none configured) it answers 401.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    if (!process.env.CRON_SECRET) console.error("event-reminders cron: CRON_SECRET is not set — refusing.");
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    const summary = await runEventEmailCron();
    console.info("event-reminders cron:", JSON.stringify(summary));
    return Response.json({ ok: true, ...summary }, { headers: NO_STORE });
  } catch (error) {
    console.error("event-reminders cron failed:", error);
    return Response.json({ ok: false, error: "The job failed. See the logs." }, { status: 500, headers: NO_STORE });
  }
}
