import * as db from "@/db/points";

/**
 * YRC Strides leaderboard data layer. The numbers (src/db/points.ts) already
 * leave out members who opted out or have nothing to show. Never throws: a
 * database that doesn't answer yields an empty board ([] or null).
 *
 * Nothing is kept here: the pages that show it are cached for 5 minutes and
 * cleared when a member hides or goes.
 */

export interface LeaderboardEntry {
  firstName: string;
  avatarUrl: string | null;
  totalPoints: number;
  eventsAttended: number;
}

export interface CommunityStats {
  members: number;
  totalStrides: number;
  totalCheckins: number;
}

/** Top members by strides, then attendance. */
export async function getLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
  try {
    return (await db.leaderboard(limit)).map((row) => ({
      firstName: row.first_name?.trim() || "YRC member",
      avatarUrl: row.avatar_url,
      totalPoints: row.total_points,
      eventsAttended: row.events_attended,
    }));
  } catch (error) {
    console.error("Failed to load the leaderboard:", error);
    return [];
  }
}

/** Community-wide totals for the homepage strip. */
export async function getCommunityStats(): Promise<CommunityStats | null> {
  try {
    const row = await db.communityStats();
    return { members: row.members, totalStrides: row.total_strides, totalCheckins: row.total_checkins };
  } catch (error) {
    console.error("Failed to load community stats:", error);
    return null;
  }
}
