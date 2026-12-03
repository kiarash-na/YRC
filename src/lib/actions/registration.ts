"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { notifyPromotions } from "@/lib/event-emails";
import {
  parseCancelRpc,
  parseRegisterRpc,
  shouldNotifyAfterCancel,
  toAvailabilityMap,
  type Availability,
  type RegistrationResult,
  type UnregistrationResult,
} from "@/lib/registration-state";
import { createClient } from "@/lib/supabase/server";

/*
 * Member registration for upcoming events, with capacity + waitlist.
 *
 * Everything runs with the member's OWN session (never the service role):
 * the register_for_event / cancel_registration database functions
 * (supabase/migrations/0014) identify the member by auth.uid(), lock the
 * event row so concurrent sign-ups can't overbook, put the member on the
 * waitlist when the event is full, and hand a freed spot to the first
 * person waiting. Both are idempotent.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * After a change: fresh counts for the widget, and the cached pages that
 * show them — the event page, every open week of its weekly series (each
 * page's dropdown shows all weeks) and the admin event page.
 */
async function afterChange(supabase: Supabase, eventId: string): Promise<Availability | null> {
  const [availability, event] = await Promise.all([
    supabase.rpc("get_event_availability", { p_event_ids: [eventId] }),
    supabase.from("events").select("slug, series_slug").eq("id", eventId).maybeSingle(),
  ]);

  const slugs = new Set<string>();
  if (event.data?.slug) slugs.add(event.data.slug);
  if (event.data?.series_slug) {
    const { data: weeks } = await supabase
      .from("events")
      .select("slug")
      .eq("series_slug", event.data.series_slug)
      .eq("is_past", false);
    for (const week of weeks ?? []) slugs.add(week.slug);
  }
  for (const slug of slugs) revalidatePath(`/events/${slug}`);
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/admin/events");

  if (availability.error) {
    console.error("get_event_availability failed:", availability.error.code, availability.error.message);
    return null;
  }
  return toAvailabilityMap(availability.data)[eventId] ?? null;
}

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

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "not_authenticated" };

  const { data, error } = await supabase.rpc("register_for_event", { p_event_id: eventId });
  if (error) {
    console.error("register_for_event failed:", error.code, error.message);
    return { status: "error" };
  }

  const result = parseRegisterRpc(data);
  if (result.status !== "registered" && result.status !== "waitlisted") {
    if (result.status === "error") console.error("register_for_event: unexpected result", data);
    return { status: result.status };
  }

  // Free spots go to people already waiting first — tell them.
  if (result.promoted > 0) notifyPromotionsLater(eventId);
  const availability = await afterChange(supabase, eventId);
  return result.status === "waitlisted"
    ? { status: "waitlisted", position: result.position, availability }
    : { status: "registered", availability };
}

/**
 * Cancel the signed-in member's own registration (or waitlist place) for an
 * upcoming event. A freed spot goes to the first person on the waitlist,
 * who is emailed. Cancelling nothing reports "unregistered".
 */
export async function unregisterFromEvent(eventId: string): Promise<UnregistrationResult> {
  if (typeof eventId !== "string" || !UUID_RE.test(eventId)) return { status: "error" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "not_authenticated" };

  const { data, error } = await supabase.rpc("cancel_registration", { p_event_id: eventId });
  if (error) {
    console.error("cancel_registration failed:", error.code, error.message);
    return { status: "error" };
  }

  const result = parseCancelRpc(data);
  if (result.status !== "unregistered") {
    if (result.status === "error") console.error("cancel_registration: unexpected result", data);
    return { status: result.status };
  }

  if (shouldNotifyAfterCancel(result)) notifyPromotionsLater(eventId);
  const availability = await afterChange(supabase, eventId);
  return { status: "unregistered", availability };
}
