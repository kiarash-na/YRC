import { expect, test, type Page } from "@playwright/test";

import { test as adminTest } from "./fixtures";

/**
 * Smoke: every public page and the main admin pages render — 200, a main
 * landmark, one visible h1, and no console errors of our own. Read-only:
 * the server renders live data, so these tests only look (no form is
 * submitted, nothing is clicked that writes). Details are left to the
 * feature specs — only headings/landmarks are asserted here.
 */

/**
 * Console noise that isn't ours to fix. Anything logged from another origin
 * is ignored (ImageKit can 302/500 for ~1 min while it first builds a video
 * variant — the hero then falls back to the original; map tiles), plus
 * these messages.
 */
const KNOWN_NOISE: RegExp[] = [
  /WebGL/i, // MapLibre in headless Chromium without a GPU
];

/** Collects console errors and uncaught exceptions from our own origin. */
function watchErrors(page: Page, origin: string) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const source = message.location().url;
    if (source && !source.startsWith(origin)) return;
    if (KNOWN_NOISE.some((re) => re.test(message.text()))) return;
    errors.push(`${message.text()}${source ? ` (${source})` : ""}`);
  });
  page.on("pageerror", (error) => errors.push(`Uncaught: ${error.message}`));
  return errors;
}

async function expectPageRenders(page: Page, path: string, origin: string, heading?: string | RegExp) {
  const errors = watchErrors(page, origin);
  const response = await page.goto(path);
  expect(response?.status(), `${path} status`).toBe(200);
  await expect(page.getByRole("main")).toBeVisible();
  const h1 = page.locator("h1");
  await expect(h1, `${path} has one h1`).toHaveCount(1);
  await expect(h1).toBeVisible();
  if (heading) await expect(h1).toHaveText(heading);
  else await expect(h1).not.toHaveText(/^\s*$/);
  // Let hydration and client effects run before judging the console.
  await page.waitForLoadState("load");
  await page.waitForTimeout(750);
  expect(errors, `${path} console errors`).toEqual([]);
}

/** First link on a listing page that leads to a detail page, if any. */
async function firstDetailLink(page: Page, listing: string, prefix: string, exclude: RegExp) {
  await page.goto(listing);
  const hrefs = await page
    .locator(`main a[href^="${prefix}"]`)
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  return hrefs.find((href) => !exclude.test(href.split(/[?#]/)[0]));
}

test.describe("public pages", () => {
  const pages: [string, (string | RegExp)?][] = [
    ["/"],
    ["/events", "YRC Events"],
    ["/events/past", "Past Events"],
    ["/events/all", "All Events"],
    ["/journal"],
    ["/community"],
    ["/about"],
    ["/login", "Member login"],
  ];

  for (const [path, heading] of pages) {
    test(`${path} renders`, async ({ page, baseURL }) => {
      await expectPageRenders(page, path, baseURL!, heading);
    });
  }

  test("an event detail page renders", async ({ page, baseURL }) => {
    const href =
      (await firstDetailLink(page, "/events/all", "/events/", /^\/events\/(all|past)$|\.ics$/)) ??
      (await firstDetailLink(page, "/events/past", "/events/", /^\/events\/(all|past)$|\.ics$/));
    test.skip(!href, "no events in the database");
    await expectPageRenders(page, href!, baseURL!);
    // The calendar file for the same event.
    const ics = await page.request.get(`${href!.split(/[?#]/)[0]}/calendar.ics`);
    expect(ics.status()).toBe(200);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    expect(await ics.text()).toMatch(/^BEGIN:VCALENDAR\r\n[\s\S]*END:VCALENDAR\r\n$/);
  });

  test("a journal post renders", async ({ page, baseURL }) => {
    const href = await firstDetailLink(page, "/journal", "/journal/", /^\/journal\/?$/);
    test.skip(!href, "no journal posts in the database");
    await expectPageRenders(page, href!, baseURL!);
  });

  test("/terms (legal notice, privacy, terms, cookies) renders", async ({ page, baseURL }) => {
    await expectPageRenders(page, "/terms", baseURL!);
  });

  test("an unknown page is a 404", async ({ page }) => {
    const response = await page.goto("/this-page-does-not-exist-e2e");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/isn.t here/);
    await expect(page.getByRole("link", { name: "See upcoming events" })).toHaveAttribute("href", "/events");
  });

  test("no page scrolls sideways on a 390 px phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [path] of pages) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("SEO files", () => {
  test("/sitemap.xml lists the public pages", async ({ request }) => {
    const response = await request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("xml");
    const xml = await response.text();
    expect(xml).toContain("<urlset");
    for (const path of ["/events", "/journal", "/community", "/about"]) {
      expect(xml).toMatch(new RegExp(`<loc>[^<]*${path}</loc>`));
    }
  });

  test("/robots.txt keeps a non-production server out of search engines", async ({ request }) => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);
    // Test mode only runs off production (src/lib/e2e.ts), so this server
    // must never be indexable.
    expect(await response.text()).toMatch(/User-Agent: \*\s+Disallow: \/\s*$/im);
  });
});

test.describe("member-only pages without a session", () => {
  for (const path of ["/admin", "/admin/events", "/profile"]) {
    test(`${path} redirects to /login`, async ({ page }) => {
      await page.goto(path);
      const url = new URL(page.url());
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe(path);
      await expect(page.getByRole("heading", { level: 1, name: "Member login" })).toBeVisible();
    });
  }
});

adminTest.describe("admin pages (test-mode admin)", () => {
  // Loose on purpose: these pages are being reworked; the h1 just has to
  // name the section.
  const adminPages: [string, RegExp][] = [
    ["/admin", /Overview/],
    ["/admin/events", /Events/],
    ["/admin/members", /Members/],
    ["/admin/scoring", /Scoring/],
    ["/admin/newsletter", /Newsletter/],
    ["/admin/mail", /Mail/],
    ["/admin/journal", /Journal/],
    ["/admin/journal/new", /New post/],
    ["/admin/studio", /Studio/],
    ["/admin/brand", /Brand/],
  ];

  for (const [path, heading] of adminPages) {
    adminTest(`${path} renders`, async ({ page, baseURL }) => {
      await expectPageRenders(page, path, baseURL!, heading);
      expect(new URL(page.url()).pathname).toBe(path);
    });
  }

  adminTest("admin pages work on a 360 px phone: no sideways scroll, every section in the menu", async ({ page }) => {
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 780 });
      for (const [path] of adminPages) {
        await page.goto(path);
        await expect(page.locator("h1")).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${path} overflows by ${overflow}px at ${width} px`).toBeLessThanOrEqual(0);
      }
    }
    // The mobile bar's menu lists every section (nothing hidden off-screen).
    const menu = page.getByRole("button", { name: "Menu" });
    await menu.click();
    await expect(page.getByRole("button", { name: "Close" })).toHaveAttribute("aria-expanded", "true");
    for (const name of ["Overview", "Agent", "Mail", "Events", "Journal", "Studio", "Brand", "Media", "Scoring", "Members", "Newsletter", "Admins", "Back to site", "Log out"]) {
      await expect(page.getByRole("banner").getByRole("link", { name, exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
  });
});

adminTest.describe("Studio and brand (test-mode admin)", () => {
  adminTest("the Studio draws its preview from the fields", async ({ page }) => {
    await page.goto("/admin/studio?template=announcement");
    const preview = page.getByTestId("studio-preview");
    await expect(preview).toBeVisible();
    // The preview is a PNG drawn by the render route.
    const first = await preview.getAttribute("src");
    expect(first).toMatch(/^\/admin\/studio\/render\?spec=/);
    const image = await page.request.get(first!);
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
    await page.getByRole("textbox", { name: /^Title \(/ }).fill("Night\nRun");
    await expect.poll(() => preview.getAttribute("src")).not.toBe(first);
    // A broken design says why instead of drawing.
    await page.getByRole("textbox", { name: /^Title \(/ }).fill("");
    await expect(page.getByText("A design needs a title.")).toBeVisible();
  });

  adminTest("the render route refuses broken designs and strangers", async ({ page, browser, baseURL }) => {
    expect((await page.request.get("/admin/studio/render?spec=broken")).status()).toBe(400);
    const context = await browser.newContext({ baseURL });
    const response = await context.request.get("/admin/studio/render?spec=x", { maxRedirects: 0 });
    expect(response.status()).not.toBe(200);
    await context.close();
  });

  adminTest("the brand page shows the guideline and the templates", async ({ page }) => {
    await page.goto("/admin/brand");
    for (const name of ["Logo", "Colours", "Type", "Templates", "Voice"]) {
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    }
    await expect(page.getByText("#ffcc04")).toBeVisible();
    await expect(page.getByRole("img", { name: "Event poster example" })).toBeVisible();
  });
});
