import { expect, test, type Page } from "@playwright/test";

import { findEvents, stubThirdParties, type EventsToVisit } from "./third-parties";

/**
 * What an anonymous visitor's browser stores and contacts (/terms#cookies):
 * no cookies, no Tally/Strava/Google/unpkg request before a click, member
 * photos through /avatar, the Join form's script only on the first click,
 * and the route map's basemap only when the map comes near. Read-only; every
 * third party is answered locally.
 */

/** Hosts an anonymous visitor must never contact without clicking something. */
const NEVER_BEFORE_A_CLICK = [
  "tally.so",
  "unpkg.com",
  "dgalywyr863hv.cloudfront.net",
  "googleusercontent.com",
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

test("the Join form's script loads on the first click only, once", async ({ page }) => {
  const urls = recordRequests(page);
  // A stand-in for Tally's embed.js: a global with openPopup and the same
  // delegated click handling (data-tally-open buttons, #tally-open= links).
  await page.route("https://tally.so/widgets/embed.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        window.__tallyOpened = [];
        window.Tally = { openPopup: function (id, options) { window.__tallyOpened.push(id); } };
        document.addEventListener("click", function (e) {
          var button = e.target.closest("[data-tally-open]");
          if (button) { e.preventDefault(); window.Tally.openPopup(button.dataset.tallyOpen, {}); return; }
          var link = e.target.closest("a");
          if (link && link.href.indexOf("#") < link.href.indexOf("tally-open")) {
            e.preventDefault();
            window.Tally.openPopup(new URLSearchParams(link.href.split("#")[1]).get("tally-open"), {});
          }
        });
      `,
    }),
  );
  const opened = () => page.evaluate(() => (window as unknown as { __tallyOpened?: string[] }).__tallyOpened ?? []);

  await page.goto("/");
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  expect(hits(urls, "tally.so"), "no Tally request on load").toEqual([]);

  const footer = page.getByRole("contentinfo");
  // The hash-link variant first (footer nav), then the data-tally-* button.
  await footer.getByRole("link", { name: "JOIN YRC" }).click();
  await expect.poll(opened).toEqual(["44Zrzb"]);
  await footer.getByRole("button", { name: "JOIN YRC" }).click();
  await expect.poll(opened).toEqual(["44Zrzb", "44Zrzb"]);

  expect(urls.filter((url) => url === "https://tally.so/widgets/embed.js"), "one script request").toHaveLength(1);
  expect(new URL(page.url()).pathname).toBe("/");
});

test("if Tally's script can't load, the button goes to the form page", async ({ page }) => {
  await page.route("https://tally.so/widgets/embed.js", (route) => route.abort());
  await page.goto("/");
  await page.waitForLoadState("load");
  await page.getByRole("contentinfo").getByRole("button", { name: "JOIN YRC" }).click();
  await expect(page).toHaveURL("https://tally.so/r/44Zrzb");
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
