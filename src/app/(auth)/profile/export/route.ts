import { SERVER } from "@/db/access";
import { subscriberByEmail } from "@/db/mail";
import { getLogin, getProfile, memberAttendance, memberPoints, memberRegistrations } from "@/db/members";
import { myJoinSync, seenJoins } from "@/db/strava";
import { currentMember } from "@/lib/current-member";
import { buildMemberExport, exportFileName } from "@/lib/member-account";
import { realEmail } from "@/lib/participants";

const NO_STORE = { "Cache-Control": "no-store" };

function failure(status: number, error: string) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

/**
 * GET /profile/export — "Download my data" on /profile/settings: a JSON file
 * with everything Yas Rise stores about the signed-in member.
 *
 * Everything is asked for as this member, so only their own rows come back.
 * The newsletter row is looked up by the member's own real email. Strava
 * tokens are never included.
 */
export async function GET() {
  const user = await currentMember();
  if (!user) return failure(401, "Sign in to download your data.");

  const { as, id } = user;
  const email = realEmail(user.email);
  try {
    const [login, profile, registrations, attendance, scores, newsletter, sync, stravaJoinsSeen] = await Promise.all([
      getLogin(as, id),
      getProfile(as, id),
      memberRegistrations(as, id),
      memberAttendance(as, id),
      memberPoints(as, id),
      email ? subscriberByEmail(SERVER, email) : null,
      myJoinSync(as),
      seenJoins(as),
    ]);
    const data = buildMemberExport({
      user: login ?? user,
      profile,
      registrations,
      attendance,
      scores,
      newsletter,
      stravaJoinSync: sync.enabled_at ? { enabled_at: sync.enabled_at, checked_at: sync.checked_at } : null,
      stravaJoinsSeen,
    });
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        ...NO_STORE,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${exportFileName()}"`,
      },
    });
  } catch (error) {
    console.error("profile export failed:", error);
    return failure(500, "Couldn't prepare your data. Try again in a minute.");
  }
}
