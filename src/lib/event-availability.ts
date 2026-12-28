import { eventAvailability } from "@/db/registrations";
import { toAvailabilityMap, type Availability } from "@/lib/registration-state";

/**
 * Capacity + confirmed/waitlist counts for the given events (counts only, no
 * names), for the first paint of the cached pages; the browser asks again
 * (/api/registrations). Events missing from the map are treated as unlimited.
 * Never throws.
 */
export async function getEventAvailability(eventIds: string[]): Promise<Record<string, Availability>> {
  if (!eventIds.length) return {};
  try {
    return toAvailabilityMap(await eventAvailability(eventIds));
  } catch (error) {
    console.error("event availability failed:", error);
    return {};
  }
}
