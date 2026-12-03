import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * The event page's Register box for an anonymous visitor. Read-only: the
 * page renders live events, nothing is submitted, and the capacity states
 * come from intercepting the browser's get_event_availability call (the
 * widget refreshes the server-rendered counts on mount).
 */

interface UpcomingEvent {
  id: string;
  slug: string;
  series_slug: string | null;
}

let oneOff: UpcomingEvent | undefined;
let weekly: UpcomingEvent[] = [];

test.beforeAll(async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return;
  const { data } = await createClient(url, key, { auth: { persistSession: false } })
    .from("events")
    .select("id, slug, series_slug")
    .eq("is_past", false)
    .order("event_date", { ascending: true });
  const events = (data ?? []) as UpcomingEvent[];
  oneOff = events.find((e) => !e.series_slug);
  const series = events.find((e) => e.series_slug)?.series_slug;
  weekly = series ? events.filter((e) => e.series_slug === series) : [];
});

const loginHref = (slug: string) => `/login?next=${encodeURIComponent(`/events/${slug}?register=1`)}`;

/** Answer the widget's availability refresh with these counts for every event asked about. */
async function mockAvailability(
  page: Page,
  counts: (index: number) => { capacity: number | null; confirmed: number; waitlisted: number },
) {
  await page.route("**/rest/v1/rpc/get_event_availability", async (route) => {
    const ids: string[] = JSON.parse(route.request().postData() ?? "{}").p_event_ids ?? [];
    await route.fulfill({ json: ids.map((id, i) => ({ event_id: id, ...counts(i) })) });
  });
}

const cta = (page: Page) => page.locator("aside").getByRole("button", { name: /^(Register|Join the waitlist)$/ });

test.describe("event registration (guest)", () => {
  test("Register sends a guest to login and back with the register flag", async ({ page }) => {
    test.skip(!oneOff, "no upcoming one-off event");
    const myRegistrations: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/rpc/get_my_registrations")) myRegistrations.push(request.url());
    });
    await page.goto(`/events/${oneOff!.slug}`);
    await expect(cta(page)).toHaveAttribute("href", loginHref(oneOff!.slug));
    await page.waitForLoadState("networkidle");
    expect(myRegistrations, "guests never ask for their registrations").toHaveLength(0);
  });

  test("arriving with ?register=1 as a guest continues to login", async ({ page }) => {
    test.skip(!oneOff, "no upcoming one-off event");
    await page.goto(`/events/${oneOff!.slug}?register=1`);
    await page.waitForURL(/\/login\?/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(`/events/${oneOff!.slug}?register=1`);
  });

  test("shows the spots left, and only a few left", async ({ page }) => {
    test.skip(!oneOff, "no upcoming one-off event");
    await mockAvailability(page, () => ({ capacity: 20, confirmed: 12, waitlisted: 0 }));
    await page.goto(`/events/${oneOff!.slug}`);
    await expect(page.locator("aside").getByText("8 of 20 spots left")).toBeVisible();
    await expect(cta(page)).toHaveText("Register");

    await page.unroute("**/rest/v1/rpc/get_event_availability");
    await mockAvailability(page, () => ({ capacity: 20, confirmed: 18, waitlisted: 0 }));
    await page.reload();
    await expect(page.locator("aside").getByText("Only 2 spots left")).toBeVisible();
  });

  test("a full event offers the waitlist (still via login)", async ({ page }) => {
    test.skip(!oneOff, "no upcoming one-off event");
    await mockAvailability(page, () => ({ capacity: 20, confirmed: 20, waitlisted: 3 }));
    await page.goto(`/events/${oneOff!.slug}`);
    await expect(cta(page)).toHaveText("Join the waitlist");
    await expect(page.locator("aside").getByText("Event is full — 3 on the waitlist")).toBeVisible();
    await expect(cta(page)).toHaveAttribute("href", loginHref(oneOff!.slug));
  });

  test("the weekly dropdown marks full weeks", async ({ page }) => {
    test.skip(weekly.length < 2, "no weekly run with two open weeks");
    // Page of the first week; the second week is full.
    await mockAvailability(page, (i) =>
      i === 1 ? { capacity: 10, confirmed: 10, waitlisted: 2 } : { capacity: 10, confirmed: 4, waitlisted: 0 },
    );
    await page.goto(`/events/${weekly[0].slug}`);
    const select = page.locator("aside select");
    await expect(select.locator("option").nth(1)).toHaveText(/· full$/);
    await expect(page.locator("aside").getByText("6 of 10 spots left")).toBeVisible();

    await select.selectOption({ index: 1 });
    await expect(cta(page)).toHaveText("Join the waitlist");
    await expect(cta(page)).toHaveAttribute("href", loginHref(weekly[1].slug));
  });
});
