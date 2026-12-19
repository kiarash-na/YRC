import { cronAuthorized } from "@/app/api/cron/cron-auth";
import { refreshToken } from "@/lib/instagram";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

/**
 * GET /api/cron/instagram-token — daily (vercel.json): renews the connected
 * Instagram account's 60-day token once it is a week old, so it never runs
 * out while the dashboard is in use. Same Bearer $CRON_SECRET check as the
 * event-email job.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  try {
    const outcome = await refreshToken();
    if (outcome === "expired") console.error("instagram-token cron: the token expired; reconnect on /admin/studio.");
    return Response.json({ ok: true, outcome }, { headers: NO_STORE });
  } catch (error) {
    console.error("instagram-token cron failed:", error);
    return Response.json({ ok: false, error: "The job failed. See the logs." }, { status: 500, headers: NO_STORE });
  }
}
