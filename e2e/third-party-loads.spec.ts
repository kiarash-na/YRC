import { expect, test, type Page } from "@playwright/test";

import { findEvents, stubThirdParties, stubTurnstile, type EventsToVisit } from "./third-parties";

/**
 * What an anonymous visitor's browser stores and contacts (/terms#cookies):
 * no cookies, no WhatsApp/Strava/Google/unpkg request before a click, member
 * photos through /avatar, "Join YRC" and the WhatsApp community as plain
 * links, and the route map's basemap only when the map comes near.
 * Read-only; every third party is answered locally.
 */

/** Hosts an anonymous visitor must never contact without clicking something. */
const NEVER_BEFORE_A_CLICK = [
  "challenges.cloudflare.com",
  "whatsapp.com",
  "whatsapp.net",
  "unpkg.com",
  "dgalywyr863hv.cloudfront.net",
  "googleusercontent.com",
  "imagekit.io",
  "strava.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
];

let events: EventsToVisit = {};
test.beforeAll(async () => {
  events = await findEvents();
});

/** Every request URL the page makes (stubbed ones included). */
function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  return urls;
}

const hostOf = (url: string) => new URL(url).hostname;
const hits = (urls: string[], host: string) =>
  urls.filter((url) => hostOf(url) === host || hostOf(url).endsWith(`.${host}`));

/** Scroll to the bottom in steps, so lazy content (images, maps) loads. */
async function scrollThrough(page: Page) {
  await page.mouse.move(200, 200);
  for (let i = 0; i < 40; i++) {
    const done = await page.evaluate(
      () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2,
    );
    if (done) break;
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(120);
  }
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
}

test.beforeEach(async ({ page, baseURL }) => {
  await stubThirdParties(page, new URL(baseURL!).origin);
});

test("anonymous pages set no cookies and contact no third party before a click", async ({ page, context }) => {
  test.setTimeout(120_000);
  const urls = recordRequests(page);
  const paths = ["/", "/events", "/community", "/journal"];
  if (events.withRoute) paths.push(`/events/${events.withRoute}`);
  if (events.upcoming) paths.push(`/events/${events.upcoming}`);

  const avatarSrcs: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState("load");
    await scrollThrough(page);
    avatarSrcs.push(
      ...(await page
        .locator('[data-slot="avatar-image"]')
        .evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src") ?? ""))),
    );
  }

  expect(await context.cookies(), "cookies").toEqual([]);
  for (const host of NEVER_BEFORE_A_CLICK) {
    expect(hits(urls, host), `requests to ${host}`).toEqual([]);
  }
  for (const src of avatarSrcs) expect(src, "member photo source").toMatch(/^\/avatar\?u=/);
});

for (const [path, field] of [
  ["/login", "Email"],
  ["/", "Your email"],
] as const) {
  test(`Turnstile loads only once the form on ${path} is touched, and sets no cookie`, async ({ page, context }) => {
    await stubTurnstile(page);
    const urls = recordRequests(page);
    await page.goto(path);
    await scrollThrough(page);
    expect(hits(urls, "challenges.cloudflare.com"), "before a touch").toEqual([]);
    const input = path === "/" ? page.getByPlaceholder(field) : page.getByLabel(field, { exact: true });
    await input.first().focus();
    await expect.poll(() => hits(urls, "challenges.cloudflare.com").length).toBe(1);
    expect(await context.cookies()).toEqual([]);
  });
}

const WHATSAPP_INVITE = /^https:\/\/chat\.whatsapp\.com\/\w+$/;

// Buttons that are links render as <a role="button">, so these find anchors
// by their text rather than by the link role.
test("Join YRC goes to the member sign-up; WhatsApp opens the community in a new tab", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  // The footer's nav link and its CTA button both lead to the member area.
  const joins = footer.locator("a", { hasText: "JOIN YRC" });
  await expect(joins).toHaveCount(2);
  for (const join of await joins.all()) await expect(join).toHaveAttribute("href", "/login");

  const whatsapp = footer.locator("a", { hasText: "WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", WHATSAPP_INVITE);
  await expect(whatsapp).toHaveAttribute("target", "_blank");

  await joins.first().click();
  await expect(page).toHaveURL(/\/login$/);
});

test("an event page offers Contact organiser and the WhatsApp community card", async ({ page }) => {
  test.skip(!events.upcoming, "no upcoming event");
  await page.goto(`/events/${events.upcoming}`);
  const main = page.getByRole("main");
  const contact = main.locator("a", { hasText: "Contact organiser" });
  await expect(contact).toHaveAttribute("href", WHATSAPP_INVITE);
  await expect(contact).toHaveAttribute("target", "_blank");
  await expect(main.getByText("Join our WhatsApp community")).toBeVisible();
  const join = main.locator("a", { hasText: /^Join \(opens WhatsApp in a new tab\)$/ });
  await expect(join).toHaveAttribute("href", WHATSAPP_INVITE);
});

test("the route map loads CARTO only on approach, and its worker from our origin", async ({ page }) => {
  test.skip(!events.withRoute, "no event with a route");
  const urls = recordRequests(page);
  const workers: { url: string; status: number; type: string }[] = [];
  page.on("response", (response) => {
    if (/\/vendor\/maplibre-gl-worker-[^/]+\.js$/.test(response.url())) {
      workers.push({ url: response.url(), status: response.status(), type: response.headers()["content-type"] ?? "" });
    }
  });

  await page.goto(`/events/${events.withRoute}`);
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  expect(hits(urls, "basemaps.cartocdn.com"), "no CARTO request before the map is near").toEqual([]);

  await page.getByRole("region", { name: "Route map" }).scrollIntoViewIfNeeded();
  await expect.poll(() => hits(urls, "basemaps.cartocdn.com").length).toBeGreaterThan(0);
  expect(hits(urls, "basemaps.cartocdn.com")[0]).toMatch(/\/gl\/positron-gl-style\/style\.json/);
  await expect.poll(() => workers.length).toBeGreaterThan(0);
  expect(workers[0].status).toBe(200);
  expect(workers[0].type).toMatch(/javascript/);
  expect(hits(urls, "unpkg.com")).toEqual([]);
});
