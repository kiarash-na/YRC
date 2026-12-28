import { expect, test, type Page } from "@playwright/test";

/**
 * The event page's Register box for an anonymous visitor. The
 * capacity states come from intercepting /api/registrations, which the
 * widget asks when the page opens.
 */

/** Invented events (sample-data/0002_events.sql). */
const oneOff = "unlimited-social";
const weeklyListing = /^\/events\/tuesday-intervals-\d{8}$/;

const loginHref = (slug: string) => `/login?next=${encodeURIComponent(`/events/${slug}?register=1`)}`;

/** Answer the widget's availability refresh with these counts for every event asked about. */
async function mockAvailability(
  page: Page,
  counts: (index: number) => { capacity: number | null; confirmed: number; waitlisted: number },
) {
  await page.route("**/api/registrations?*", async (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids")!.split(",");
    await route.fulfill({ json: { availability: Object.fromEntries(ids.map((id, i) => [id, counts(i)])), member: null } });
  });
}

const cta = (page: Page) => page.locator("aside").getByRole("button", { name: /^(Register|Join the waitlist)$/ });

test.describe("event registration (guest)", () => {
  test("Register sends a guest to login and back with the register flag", async ({ page }) => {
    const answer = page.waitForResponse("**/api/registrations?*");
    await page.goto(`/events/${oneOff}`);
    await expect(cta(page)).toHaveAttribute("href", loginHref(oneOff));
    expect((await (await answer).json()).member, "guests get no registrations").toBeNull();
  });

  test("arriving with ?register=1 as a guest continues to login", async ({ page }) => {
    await page.goto(`/events/${oneOff}?register=1`);
    await page.waitForURL(/\/login\?/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(`/events/${oneOff}?register=1`);
  });

  test("a guest still gets to login, once, when nothing answers", async ({ page }) => {
    await page.route("**/api/registrations?*", (route) => route.fulfill({ status: 500 }));
    await page.goto(`/events/${oneOff}?register=1`);
    await page.waitForURL(/\/login\?/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(`/events/${oneOff}?register=1`);
  });

  test("shows the spots left, and only a few left", async ({ page }) => {
    await mockAvailability(page, () => ({ capacity: 20, confirmed: 12, waitlisted: 0 }));
    await page.goto(`/events/${oneOff}`);
    await expect(page.locator("aside").getByText("8 of 20 spots left")).toBeVisible();
    await expect(cta(page)).toHaveText("Register");

    await page.unroute("**/api/registrations?*");
    await mockAvailability(page, () => ({ capacity: 20, confirmed: 18, waitlisted: 0 }));
    await page.reload();
    await expect(page.locator("aside").getByText("Only 2 spots left")).toBeVisible();
  });

  test("a full event offers the waitlist (still via login)", async ({ page }) => {
    await mockAvailability(page, () => ({ capacity: 20, confirmed: 20, waitlisted: 3 }));
    await page.goto(`/events/${oneOff}`);
    await expect(cta(page)).toHaveText("Join the waitlist");
    await expect(page.locator("aside").getByText("Event is full — 3 on the waitlist")).toBeVisible();
    await expect(cta(page)).toHaveAttribute("href", loginHref(oneOff));
  });

  test("the weekly dropdown marks full weeks", async ({ page }) => {
    await page.goto("/events/all");
    const hrefs = await page.locator("main a").evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
    const weekly = [...new Set(hrefs.filter((href) => weeklyListing.test(href)))].sort().map((href) => href.split("/")[2]);
    // Page of the first week; the second week is full.
    await mockAvailability(page, (i) =>
      i === 1 ? { capacity: 10, confirmed: 10, waitlisted: 2 } : { capacity: 10, confirmed: 4, waitlisted: 0 },
    );
    await page.goto(`/events/${weekly[0]}`);
    const select = page.locator("aside select");
    await expect(select.locator("option").nth(1)).toHaveText(/· full$/);
    await expect(page.locator("aside").getByText("6 of 10 spots left")).toBeVisible();

    await select.selectOption({ index: 1 });
    await expect(cta(page)).toHaveText("Join the waitlist");
    await expect(cta(page)).toHaveAttribute("href", /register%3D1$/);
    await expect(cta(page)).not.toHaveAttribute("href", loginHref(weekly[0]));
  });
});
