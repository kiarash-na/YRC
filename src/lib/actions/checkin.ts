"use server";

import { refresh } from "next/cache";

import { checkInWithToken } from "@/db/points";
import { currentMember } from "@/lib/current-member";

export type CheckInResult = {
  status:
    | "checked_in"
    | "already_checked_in"
    | "invalid_token"
    | "not_started"
    | "event_ended"
    | "not_authenticated"
    | "no_profile"
    | "error";
  points?: number;
  eventTitle?: string;
};

/**
 * Check the signed-in member into an event via its QR token. All validation
 * happens in the database (`checkInWithToken`); the token's event is never
 * given to anybody without it.
 */
export async function checkIn(token: string): Promise<CheckInResult> {
  const user = await currentMember();
  if (!user) return { status: "not_authenticated" };
  try {
    const result = await checkInWithToken(user.as, String(token));
    if (result.status === "checked_in") refresh();
    return { status: result.status, points: result.points, eventTitle: result.event?.title };
  } catch (error) {
    console.error("checkIn failed:", error);
    return { status: "error" };
  }
}
