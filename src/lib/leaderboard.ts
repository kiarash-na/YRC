import { unstable_cache } from "next/cache";

import * as db from "@/db/points";

/**
 * YRC Strides leaderboard data layer. The numbers (src/db/points.ts) already
 * leave out members who opted out or have nothing to show. Never throws: a
 * database that doesn't answer yields an empty board ([] or null).
 *
 * Both readers are wrapped in unstable_cache (5 min) so the /community board
 * and the homepage strip share one cache.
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

async function fetchLeaderboard(limit: number): Promise<LeaderboardEntry[]> {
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

async function fetchCommunityStats(): Promise<CommunityStats | null> {
  try {
    const row = await db.communityStats();
    return { members: row.members, totalStrides: row.total_strides, totalCheckins: row.total_checkins };
  } catch (error) {
    console.error("Failed to load community stats:", error);
    return null;
  }
}

const cachedLeaderboard = unstable_cache(
  fetchLeaderboard,
  ["yrc-leaderboard"], // the limit argument is part of the cache key automatically
  { revalidate: 300 },
);

const cachedCommunityStats = unstable_cache(
  fetchCommunityStats,
  ["yrc-community-stats"],
  { revalidate: 300 },
);

/** Top members by strides, then attendance. Cached for 5 minutes. */
export function getLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
  return cachedLeaderboard(limit);
}

/** Community-wide totals for the homepage strip. Cached for 5 minutes. */
export function getCommunityStats(): Promise<CommunityStats | null> {
  return cachedCommunityStats();
}
