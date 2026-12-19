import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getAuthEmails } from "@/lib/admin-users";
import {
  buildParticipants,
  type AttendanceInput,
  type Participant,
  type RegistrationInput,
} from "@/lib/participants";

/**
 * Everyone who registered for an event and/or checked in at it, with their
 * real email (service-role client; callers run requireAdmin() first). Used
 * by the admin event page and its CSV export. `failed` = a query failed, so
 * the list may be incomplete (say so rather than show "nobody").
 */
export async function loadEventParticipants(
  admin: SupabaseClient,
  eventId: string,
): Promise<{ participants: Participant[]; failed: boolean }> {
  const [registrations, attendance] = await Promise.all([
    admin
      .from("event_registrations")
      .select("profile_id, created_at, status, added_by, via_strava, profiles(id, first_name, last_name, avatar_url)")
      .eq("event_id", eventId)
      .order("created_at", { ascending: true }),
    admin
      .from("event_attendance")
      .select("profile_id, checked_in_at, checked_in_by, profiles(id, first_name, last_name, avatar_url)")
      .eq("event_id", eventId)
      .order("checked_in_at", { ascending: true }),
  ]);
  if (registrations.error) console.error("participants: registrations failed:", registrations.error.message);
  if (attendance.error) console.error("participants: attendance failed:", attendance.error.message);

  const registrationRows = (registrations.data ?? []) as RegistrationInput[];
  const attendanceRows = (attendance.data ?? []) as AttendanceInput[];
  const emails = await getAuthEmails(
    admin,
    [...new Set([...registrationRows, ...attendanceRows].map((r) => r.profile_id))],
  );
  return {
    participants: buildParticipants(registrationRows, attendanceRows, emails),
    failed: Boolean(registrations.error || attendance.error),
  };
}
