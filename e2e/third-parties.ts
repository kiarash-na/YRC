import type { Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Helpers for the cookie-notice and third-party specs: every request that
 * leaves the app's origin is answered locally (nothing reaches WhatsApp,
 * Strava, CARTO or ImageKit for real), and a read-only lookup of events to
 * visit.
 */

/** A valid, empty map style for CARTO's style.json. */
const EMPTY_STYLE = { version: 8, sources: {}, layers: [] };

/**
 * Answers every non-origin request locally: Supabase's "places left" RPC with
 * open events, CARTO's style with an empty style, everything else with an
 * empty body. Register more specific routes after this one (later routes win).
 */
export async function stubThirdParties(page: Page, origin: string) {
  await page.route(
    (url) => url.origin !== origin,
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname.endsWith("/rest/v1/rpc/get_event_availability")) {
        const ids: string[] = JSON.parse(request.postData() ?? "{}").p_event_ids ?? [];
        return route.fulfill({
          json: ids.map((id) => ({ event_id: id, capacity: null, confirmed: 0, waitlisted: 0 })),
        });
      }
      if (url.pathname.endsWith("/rest/v1/rpc/get_my_registrations")) return route.fulfill({ json: [] });
      if (url.hostname === "basemaps.cartocdn.com" && url.pathname.endsWith("style.json")) {
        return route.fulfill({ json: EMPTY_STYLE });
      }
      return route.fulfill({
        status: 200,
        contentType: request.resourceType() === "script" ? "text/javascript" : "text/plain",
        body: "",
      });
    },
  );
}

export interface EventsToVisit {
  /** An upcoming one-off event (its page has the Register CTA in the sticky aside). */
  upcoming?: string;
  /** Any event with a GPX route (its page has a route map). */
  withRoute?: string;
}

/** Read-only lookup with the publishable key (no session). */
export async function findEvents(): Promise<EventsToVisit> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return {};
  const db = createClient(url, key, { auth: { persistSession: false } });
  const [upcoming, routed] = await Promise.all([
    db
      .from("events")
      .select("slug")
      .eq("is_past", false)
      .is("series_slug", null)
      .order("event_date", { ascending: true })
      .limit(1),
    db
      .from("events")
      .select("slug")
      .not("route_line", "is", null)
      .order("is_past", { ascending: true })
      .order("event_date", { ascending: true })
      .limit(1),
  ]);
  return {
    upcoming: (upcoming.data?.[0] as { slug: string } | undefined)?.slug,
    withRoute: (routed.data?.[0] as { slug: string } | undefined)?.slug,
  };
}
