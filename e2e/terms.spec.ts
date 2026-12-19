import { expect, test, type Page } from "@playwright/test";

/**
 * The public legal page (/terms) and the links to it — read-only, no admin
 * cookie. Third-party requests (ImageKit media, map tiles) are answered
 * locally with empty bodies, so the run never leaves the machine and an
 * offline sandbox can't produce console noise. The cookie note is seeded as
 * closed (e2e/cookie-notice.spec.ts covers it).
 */

const SECTIONS = [
  { id: "legal-notice", heading: "Legal notice" },
  { id: "privacy", heading: "Privacy policy" },
  { id: "community-terms", heading: "Community terms" },
  { id: "cookies", heading: "Cookies & storage" },
];

let consoleErrors: string[] = [];

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route(
    (url) => url.origin !== origin,
    (route) =>
      route.fulfill({
        status: 200,
        contentType: route.request().resourceType() === "script" ? "text/javascript" : "text/plain",
        body: "",
      }),
  );
  // The cookie note was closed today, so it never overlaps footer clicks.
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "yrc-cookie-notice",
      JSON.stringify({ v: 1, at: new Date().toISOString().slice(0, 10) }),
    );
  });
  consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
});

test.afterEach(() => {
  expect(consoleErrors, "console errors").toEqual([]);
});

const toc = (page: Page) => page.getByRole("navigation", { name: "On this page" });

test("renders the four sections with their ids and headings", async ({ page }) => {
  await page.goto("/terms");
  await expect(page).toHaveTitle("Legal notice, privacy & terms — YRC");
  await expect(page.getByRole("heading", { level: 1, name: "Legal notice, privacy & terms" })).toBeVisible();
  await expect(page.getByText("Last updated: 19 December 2026")).toBeVisible();

  for (const { id, heading } of SECTIONS) {
    const section = page.locator(`section#${id}`);
    await expect(section).toHaveCount(1);
    await expect(section.getByRole("heading", { level: 2, name: heading, exact: true })).toBeAttached();
  }
  await expect(page.locator("#legal-notice").getByText("Kambiz Shojaei").first()).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/terms$/);
});

test("every table-of-contents link points to an existing section", async ({ page }) => {
  await page.goto("/terms");
  const links = toc(page).getByRole("link");
  await expect(links).toHaveCount(SECTIONS.length);

  for (const [i, { id, heading }] of SECTIONS.entries()) {
    const link = links.nth(i);
    await expect(link).toHaveAttribute("href", `#${id}`);
    await expect(link).toContainText(heading);
    await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
  }
});

test("table of contents jumps to a section, by mouse and by keyboard", async ({ page }) => {
  await page.goto("/terms");

  await toc(page).getByRole("link", { name: /Cookies & storage/ }).click();
  await expect(page).toHaveURL(/\/terms#cookies$/);
  await expect(page.getByRole("heading", { level: 2, name: "Cookies & storage" })).toBeInViewport();
  await expect(toc(page).getByRole("link", { name: /Cookies & storage/ })).toHaveAttribute("aria-current", "location");

  const privacyLink = toc(page).getByRole("link", { name: /Privacy policy/ });
  await privacyLink.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/terms#privacy$/);
  await expect(page.getByRole("heading", { level: 2, name: "Privacy policy" })).toBeInViewport();
});

test("footer links go to the legal page sections", async ({ page }) => {
  await page.goto("/terms");
  const footer = page.getByRole("contentinfo");
  const expected = [
    ["Legal notice", "/terms#legal-notice"],
    ["Privacy", "/terms#privacy"],
    ["Terms", "/terms#community-terms"],
    ["Cookies", "/terms#cookies"],
  ] as const;
  for (const [name, href] of expected) {
    await expect(footer.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }

  await footer.getByRole("link", { name: "Terms", exact: true }).click();
  await expect(page).toHaveURL(/\/terms#community-terms$/);
  await expect(page.getByRole("heading", { level: 2, name: "Community terms" })).toBeInViewport();
});

test("the login page links to the terms, the privacy policy and the cookies", async ({ page }) => {
  await page.goto("/login");
  const terms = page.getByRole("link", { name: "community terms" });
  const privacy = page.getByRole("link", { name: "privacy policy" });
  const cookies = page.getByRole("main").getByRole("link", { name: "cookies", exact: true });
  await expect(terms).toHaveAttribute("href", "/terms#community-terms");
  await expect(privacy).toHaveAttribute("href", "/terms#privacy");
  await expect(cookies).toHaveAttribute("href", "/terms#cookies");

  // The member pages keep a permanent legal row under the card.
  const legal = page.getByRole("navigation", { name: "Legal" });
  for (const [name, href] of [
    ["Legal notice", "/terms#legal-notice"],
    ["Privacy", "/terms#privacy"],
    ["Terms", "/terms#community-terms"],
    ["Cookies", "/terms#cookies"],
  ]) {
    await expect(legal.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }

  await privacy.click();
  await expect(page).toHaveURL(/\/terms#privacy$/);
  await expect(page.getByRole("heading", { level: 2, name: "Privacy policy" })).toBeInViewport();
});
