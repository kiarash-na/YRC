import { toAvailabilityMap, type Availability } from "@/lib/registration-state";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Capacity + confirmed/waitlist counts for the given events, read with the
 * anon key (get_event_availability is public: counts only, no names), so
 * ISR pages stay static. Returns event id → availability; events missing
 * from the map are treated as unlimited. Never throws.
 */
export async function getEventAvailability(eventIds: string[]): Promise<Record<string, Availability>> {
  const ids = [...new Set(eventIds)].slice(0, 200);
  if (!ids.length || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return {};
  }
  try {
    const { data, error } = await createPublicClient().rpc("get_event_availability", { p_event_ids: ids });
    if (error) {
      console.error("get_event_availability failed:", error.code, error.message);
      return {};
    }
    return toAvailabilityMap(data);
  } catch (error) {
    console.error("get_event_availability failed:", error);
    return {};
  }
}
