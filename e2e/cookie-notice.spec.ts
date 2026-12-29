import { expect, test, type Locator, type Page } from "@playwright/test";

import { isMissingClip } from "./fixtures";
import { findEvents, stubThirdParties, type EventsToVisit } from "./third-parties";

/**
 * The cookie note (src/components/cookie-notice.tsx): informational, bottom
 * left, revealed on the first scroll, closed for 12 months by "Got it".
 * Read-only: every test starts in a fresh browser context and third parties
 * are answered locally.
 */

const KEY = "yrc-cookie-notice";

let events: EventsToVisit = {};
test.beforeAll(async () => {
  events = await findEvents();
});

let consoleErrors: string[] = [];

test.beforeEach(async ({ page, baseURL }) => {
  await stubThirdParties(page, new URL(baseURL!).origin);
  consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && !/WebGL/i.test(msg.text()) && !isMissingClip(msg)) consoleErrors.push(msg.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
});

test.afterEach(() => {
  expect(consoleErrors, "console errors").toEqual([]);
});

const notice = (page: Page) => page.getByRole("region", { name: "Cookie notice" });

/**
 * Load a page and wait until its content has replaced the route's loading
 * state ("load" can fire before React reveals the streamed page; a scroll in
 * that window is moved by scroll anchoring once the content arrives).
 */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("load");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
}

/** Open a page, then scroll a little (the note's trigger). */
async function openAndScroll(page: Page, path: string) {
  await open(page, path);
  await page.mouse.move(200, 200);
  await page.mouse.wheel(0, 500);
}

/** Is the element at the centre of `target` inside the cookie note? */
async function noticeIsOnTop(page: Page, target: Locator): Promise<boolean> {
  const box = (await target.boundingBox())!;
  return page.evaluate(
    ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('[aria-label="Cookie notice"]')),
    [box.x + box.width / 2, box.y + box.height / 2],
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/** Wait for the page's finite animations (entrances) to end before measuring. */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

test("appears bottom-left only after the first scroll", async ({ page }) => {
  await open(page, "/");
  await page.waitForTimeout(600);
  await expect(notice(page)).toHaveCount(0);

  await page.mouse.move(200, 200);
  await page.mouse.wheel(0, 500);
  const card = notice(page);
  await expect(card).toBeVisible();
  await expect(card).toContainText("Cookies — just the essentials.");
  await expect(card).toContainText("No tracking, no analytics, no ads.");
  await expect(card.getByRole("button")).toHaveCount(1);
  await expect(card.getByRole("button", { name: "Got it, hide cookie notice" })).toHaveText("Got it");

  await settle(page);
  const viewport = page.viewportSize()!;
  const box = (await card.boundingBox())!;
  expect(box.x, "left edge").toBeLessThanOrEqual(24);
  expect(box.x + box.width, "stays in the left half").toBeLessThan(viewport.width / 2);
  expect(Math.abs(viewport.height - (box.y + box.height) - 24), "24px from the bottom").toBeLessThanOrEqual(1);
  expect(box.width).toBeLessThanOrEqual(384);

  // Focus never lands under it, and the page end can be scrolled clear of it.
  const padding = await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom);
  expect(parseFloat(padding)).toBeCloseTo(box.height + 24, -1);
});

test("stays under the open menu on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAndScroll(page, "/");
  const card = notice(page);
  await expect(card).toBeVisible();
  // Compact on phones: one link, the short sentence.
  await expect(card.getByRole("link", { name: "What we store" })).toBeVisible();
  await expect(card.getByRole("link", { name: "Privacy" })).toBeHidden();
  // innerText: the longer sentence is in the DOM, only hidden below sm.
  await expect(card).not.toContainText("analytics", { useInnerText: true });
  // The note leaves the bottom-right corner free (video pause toggles).
  await settle(page);
  const box = (await card.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390 - 64);

  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  expect(await noticeIsOnTop(page, card), "menu covers the note").toBe(false);
});

test("its links lead to the cookie and privacy sections of /terms", async ({ page }) => {
  await openAndScroll(page, "/");
  await notice(page).getByRole("link", { name: "What we store" }).click();
  await expect(page).toHaveURL(/\/terms#cookies$/);
  await expect(page.getByRole("heading", { level: 2, name: "Cookies & storage" })).toBeInViewport();
  await expect(notice(page)).toHaveCount(0);

  await openAndScroll(page, "/events");
  await notice(page).getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/terms#privacy$/);
  await expect(page.getByRole("heading", { level: 2, name: "Privacy policy" })).toBeInViewport();
});

test("Got it hides it for good: after a reload and on other pages", async ({ page }) => {
  await openAndScroll(page, "/");
  await notice(page).getByRole("button", { name: "Got it, hide cookie notice" }).click();
  await expect(notice(page)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(
    JSON.stringify({ v: 1, at: today() }),
  );
  const padding = await page.evaluate(() => document.documentElement.style.scrollPaddingBottom);
  expect(padding, "scroll padding reset").toBe("");

  await page.reload();
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(600);
  await expect(notice(page)).toHaveCount(0);

  await openAndScroll(page, "/events");
  await page.waitForTimeout(600);
  await expect(notice(page)).toHaveCount(0);
});

test("closing it by keyboard moves focus to the main content", async ({ page }) => {
  await openAndScroll(page, "/");
  const button = notice(page).getByRole("button", { name: "Got it, hide cookie notice" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(notice(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("main");
});

test("an expired, garbage or other-version entry brings it back", async ({ page }) => {
  await page.goto("/");
  for (const stale of [
    JSON.stringify({ v: 1, at: "2024-01-01" }),
    "garbage",
    JSON.stringify({ v: 2, at: today() }),
  ]) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, stale]);
    await openAndScroll(page, "/");
    await expect(notice(page), stale).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY), "stale entry removed").toBeNull();
  }
});

test("is never shown on /terms, and nothing is stored there", async ({ page }) => {
  await openAndScroll(page, "/terms");
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(800);
  await expect(notice(page)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
});

test("at 1280 px it leaves the event page's Register button uncovered", async ({ page }) => {
  test.skip(!events.upcoming, "no upcoming one-off event");
  await page.setViewportSize({ width: 1280, height: 900 });
  await openAndScroll(page, `/events/${events.upcoming}`);
  const card = notice(page);
  await expect(card).toBeVisible();

  const aside = page.locator("aside[data-cookie-notice-avoid]");
  const register = aside.getByRole("button", { name: /^(Register|Join the waitlist)$/ });
  await expect(register).toBeInViewport();
  await settle(page);
  expect(await noticeIsOnTop(page, register), "Register is covered").toBe(false);

  // Still on the left half, just right of the sticky aside.
  const asideBox = (await aside.boundingBox())!;
  const box = (await card.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(asideBox.x + asideBox.width);
  expect(box.x).toBeLessThan(1280 / 2);
});
