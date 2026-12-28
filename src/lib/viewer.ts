import { member } from "@/db/access";
import { myRegistrations } from "@/db/registrations";
import { myJoinSync } from "@/db/strava";
import { getEventAvailability } from "@/lib/event-availability";
import { realEmail } from "@/lib/participants";
import { toMyRegistrationMap, type Availability, type MyRegistration } from "@/lib/registration-state";
import { whoIs } from "@/lib/sign-in";

/** What the Register box asks when a page opens: fresh counts, and the member's own places. */
export interface RegistrationView {
  availability: Record<string, Availability>;
  /** Null for guests. */
  member: {
    /** The account has a real email (Strava sign-ins only have a placeholder). */
    canEmail: boolean;
    mine: Record<string, MyRegistration>;
    strava: { linked: boolean; enabled: boolean };
  } | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/registrations?ids=… — also prolongs the session: the pages around it are cached for everybody. */
export async function registrationView(request: Request): Promise<Response> {
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((id) => UUID_RE.test(id)).slice(0, 50);
  const [availability, { user, cookies }] = await Promise.all([getEventAvailability(ids), whoIs(request.headers, true)]);
  let own: RegistrationView["member"] = null;
  if (user) {
    const as = member(user.id);
    const [rows, sync] = await Promise.all([
      myRegistrations(as, ids),
      // Only the Strava offer depends on it; the member's places don't.
      myJoinSync(as).catch((error) => {
        console.error("registrationView: the Strava sync state failed:", error);
        return { linked: false, enabled: false };
      }),
    ]);
    own = {
      canEmail: realEmail(user.email) !== null,
      mine: toMyRegistrationMap(rows),
      strava: { linked: sync.linked, enabled: sync.enabled },
    };
  }
  const answer = Response.json({ availability, member: own } satisfies RegistrationView, { headers: { "cache-control": "no-store" } });
  for (const cookie of cookies) answer.headers.append("set-cookie", cookie);
  return answer;
}
