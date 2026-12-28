import { SERVER } from "@/db/access";
import { findByEmail } from "@/db/members";
import { awardOnce } from "@/db/points";

/**
 * One-time points (newsletter_subscribe, strava_connect, profile_complete), at
 * the price in score_actions. The database counts each once per member. Points
 * for check-ins are written with the check-in itself.
 */

/** Never throws: points must not stop what earned them. */
export async function awardOneTimeAction(profileId: string, actionKey: string): Promise<void> {
  try {
    await awardOnce(SERVER, profileId, actionKey);
  } catch (error) {
    console.error(`award ${actionKey} failed:`, error);
  }
}

/** The member who signs in with this address, or null. Never throws. */
export async function findProfileIdByEmail(email: string): Promise<string | null> {
  try {
    return await findByEmail(SERVER, email);
  } catch (error) {
    console.error("findProfileIdByEmail failed:", error);
    return null;
  }
}
