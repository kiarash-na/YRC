import "server-only";

import type { Admin } from "@/db/access";
import { eventPeople } from "@/db/events";
import { emailsOf } from "@/db/members";
import { buildParticipants, type Participant } from "@/lib/participants";

/**
 * Everyone who registered for an event and/or checked in at it, with their
 * real email. Used by the admin event page and its CSV export. `failed` = a
 * query failed, so the list may be incomplete (say so rather than show
 * "nobody").
 */
export async function loadEventParticipants(
  as: Admin,
  eventId: string,
): Promise<{ participants: Participant[]; failed: boolean }> {
  try {
    const { registrations, attendance } = await eventPeople(as, eventId);
    const emails = await emailsOf(as, [...registrations, ...attendance].map((row) => row.profile_id));
    return { participants: buildParticipants(registrations, attendance, emails), failed: false };
  } catch (error) {
    console.error("participants failed:", error);
    return { participants: [], failed: true };
  }
}
