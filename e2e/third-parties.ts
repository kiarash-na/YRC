import type { Page } from "@playwright/test";

/**
 * Helpers for the cookie-notice and third-party specs: every request that
 * leaves the app's origin is answered locally (nothing reaches WhatsApp,
 * Strava, CARTO or ImageKit for real), and the invented events to visit
 * (sample-data/0002_events.sql).
 */

/** A valid, empty map style for CARTO's style.json. */
const EMPTY_STYLE = { version: 8, sources: {}, layers: [] };

/**
 * Answers every non-origin request locally: CARTO's style with an empty
 * style, everything else with an empty body. Register more specific routes after this one (later routes win).
 */
export async function stubThirdParties(page: Page, origin: string) {
  await page.route(
    (url) => url.origin !== origin,
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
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

/** Answers Turnstile's script locally: every check passes at once. */
export async function stubTurnstile(page: Page) {
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.turnstile = { render: (_, o) => (setTimeout(() => o.callback('e2e')), 'w'), remove() {} };",
    }),
  );
}

export interface EventsToVisit {
  /** An upcoming one-off event (its page has the Register CTA in the sticky aside). */
  upcoming?: string;
  /** Any event with a GPX route (its page has a route map). */
  withRoute?: string;
}

export const findEvents = async (): Promise<EventsToVisit> => ({ upcoming: "unlimited-social", withRoute: "route-long-run" });
