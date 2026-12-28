"use server";

import { refresh } from "next/cache";
import { after } from "next/server";

import * as db from "@/db/registrations";
import { currentMember } from "@/lib/current-member";
import { getEventAvailability } from "@/lib/event-availability";
import { notifyPromotions } from "@/lib/event-emails";
import type { RegistrationResult, UnregistrationResult } from "@/lib/registration-state";

/*
 * Member registration for upcoming events, with capacity + waitlist.
 *
 * The database does the counting and the writing in one step (src/db/registrations.ts),
 * so sign-ups at the same moment can't overbook: a member gets a confirmed
 * spot or a place on the waitlist, and a freed spot goes to the first person
 * waiting. Both are idempotent. The page cache isn't cleared: every page asks
 * the Worker for fresh counts when it opens. `refresh()` only makes this
 * browser forget the pages it kept.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Email the members a call moved up from the waitlist, after the response. */
function notifyPromotionsLater(eventId: string) {
  after(async () => {
    try {
      await notifyPromotions(eventId);
    } catch (error) {
      console.error("notifyPromotions failed:", error);
    }
  });
}

/**
 * Register the signed-in member for an upcoming event: a confirmed spot
 * while there is space, otherwise a place on the waitlist. Registering
 * again reports the current state.
 */
export async function registerForEvent(eventId: string): Promise<RegistrationResult> {
  if (typeof eventId !== "string" || !UUID_RE.test(eventId)) return { status: "error" };
  const id = eventId.toLowerCase();
  const user = await currentMember();
  if (!user) return { status: "not_authenticated" };

  try {
    const result = await db.registerForEvent(user.as, id);
    if (!("promoted" in result)) return { status: result.status };
    // Free spots go to people already waiting first — tell them.
    if (result.promoted > 0) notifyPromotionsLater(id);
    refresh();
    const availability = (await getEventAvailability([id]))[id] ?? null;
    return result.status === "waitlisted"
      ? { status: "waitlisted", position: result.position, availability }
      : { status: "registered", availability };
  } catch (error) {
    console.error("registerForEvent failed:", error);
    return { status: "error" };
  }
}

/**
 * Cancel the signed-in member's own registration (or waitlist place) for an
 * upcoming event. A freed spot goes to the first person on the waitlist,
 * who is emailed. Cancelling nothing reports "unregistered".
 */
export async function unregisterFromEvent(eventId: string): Promise<UnregistrationResult> {
  if (typeof eventId !== "string" || !UUID_RE.test(eventId)) return { status: "error" };
  const id = eventId.toLowerCase();
  const user = await currentMember();
  if (!user) return { status: "not_authenticated" };

  try {
    const result = await db.cancelRegistration(user.as, id);
    if (result.status === "closed") return { status: "closed" };
    if (result.promoted > 0) notifyPromotionsLater(id);
    refresh();
    return { status: "unregistered", availability: (await getEventAvailability([id]))[id] ?? null };
  } catch (error) {
    console.error("unregisterFromEvent failed:", error);
    return { status: "error" };
  }
}
