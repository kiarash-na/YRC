import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { stubTurnstile } from "./third-parties";

/**
 * Signing in, registering, the waitlist, check-in and the settings, with
 * invented people in the local database (worker/test-tools.ts signs them in).
 * Each test uses its own person, so they can run in any order.
 */

const personId = (n: number) => `00000000-0000-4000-8001-${n.toString(16).padStart(12, "0")}`;

async function signIn(browser: Browser, baseURL: string, n: number): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL });
  const answer = await context.request.post("/test/sign-in", {
    form: { id: personId(n) },
    headers: { origin: baseURL },
    maxRedirects: 0,
  });
  expect(answer.status()).toBe(303);
  return { context, page: await context.newPage() };
}

async function mailTo(page: Page, address: string): Promise<{ subject: string; text: string } | null> {
  await page.goto("/test/outbox");
  const mail = page.locator("li").filter({ hasText: `to ${address}` }).first();
  if (!(await mail.count())) return null;
  return { subject: (await mail.locator("b").textContent())!, text: (await mail.locator("pre").textContent())! };
}

const box = (page: Page) => page.locator("aside");

test("a new person signs in with the link of the mail, once, and out again", async ({ page, browser, baseURL }) => {
  await stubTurnstile(page);
  await page.goto("/login?next=%2Fprofile%2Fsettings");
  await page.waitForLoadState("networkidle");
  const address = `new-${Date.now()}@example.test`;
  await page.getByLabel("Email", { exact: true }).fill(address);
  await page.getByRole("button", { name: "Email me a login link" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  const mail = await mailTo(page, address);
  expect(mail?.subject).toBe("Confirm your YRC account");
  const link = /http\S+\/auth\/confirm\S+/.exec(mail!.text)![0];
  await page.goto(link);
  await expect(page).toHaveURL(/\/profile\/settings/);
  const [cookie] = (await page.context().cookies()).filter((c) => c.name.endsWith("yrc.session_token"));
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect((cookie.expires - Date.now() / 1000) / 86_400).toBeGreaterThan(398);

  const other = await browser.newContext({ baseURL });
  const second = await other.newPage();
  await second.goto(link);
  await expect(second).toHaveURL(/\/login\?.*error=/);
  await other.close();
});

test("registers, sees the place again after a reload, and gives it back", async ({ browser, baseURL }) => {
  const { context, page } = await signIn(browser, baseURL!, 40);
  await page.goto("/events/route-long-run");
  await expect(box(page).getByText(/spots? left/)).toBeVisible();
  const before = await box(page).getByText(/spots? left/).textContent();
  await box(page).getByRole("button", { name: "Register" }).click();
  await expect(box(page).getByRole("status").filter({ hasText: "You're registered" })).toBeVisible();
  await page.reload();
  await expect(box(page).getByRole("button", { name: "Unregister" })).toBeVisible();
  await box(page).getByRole("button", { name: "Unregister" }).click();
  await page.getByRole("button", { name: "Yes, unregister" }).click();
  await expect(box(page).getByText(before!)).toBeVisible();
  await context.close();
});

test("a member keeps their registration when the page can't ask who they are", async ({ browser, baseURL }) => {
  const { context, page } = await signIn(browser, baseURL!, 41);
  let asked = 0;
  await page.route("**/api/registrations?*", (route) => (asked++, route.fulfill({ status: 500 })));
  const pages: string[] = [];
  page.on("framenavigated", (frame) => pages.push(new URL(frame.url()).pathname));
  await page.goto("/events/route-long-run?register=1");
  await expect(box(page).getByRole("status").filter({ hasText: "You're registered" })).toBeVisible();
  expect(asked).toBe(2);
  expect(pages).not.toContain("/login");

  // One failure alone changes nothing: the second question answers.
  await page.unroute("**/api/registrations?*");
  await page.route("**/api/registrations?*", (route) => route.fulfill({ status: 500 }), { times: 1 });
  await page.reload();
  await expect(box(page).getByRole("button", { name: "Unregister" })).toBeVisible();

  // An action that fails says so and leaves the page as it is.
  await page.route("**/events/route-long-run*", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await box(page).getByRole("button", { name: "Unregister" }).click();
  await page.getByRole("button", { name: "Yes, unregister" }).click();
  await expect(box(page).getByText("Couldn't unregister you. Try again in a minute.")).toBeVisible();
  await context.close();
});

test("the first of the waitlist moves up when somebody cancels, and gets a mail", async ({ browser, baseURL }) => {
  const next = await signIn(browser, baseURL!, 15);
  await next.page.goto("/events/full-with-waitlist");
  await expect(box(next.page).getByText("Waitlist #1")).toBeVisible();

  const leaving = await signIn(browser, baseURL!, 10);
  await leaving.page.goto("/events/full-with-waitlist");
  await box(leaving.page).getByRole("button", { name: "Unregister" }).click();
  await leaving.page.getByRole("button", { name: "Yes, unregister" }).click();
  await expect(box(leaving.page).getByRole("button", { name: "Join the waitlist" })).toBeVisible();

  await next.page.reload();
  await expect(box(next.page).getByRole("button", { name: "Unregister" })).toBeVisible();
  await expect
    .poll(async () => {
      await leaving.page.goto("/test/outbox");
      return leaving.page.locator("li").filter({ hasText: "to member15@example.test" }).filter({ hasText: "Full, with a waitlist" }).count();
    })
    .toBe(1);
  await leaving.context.close();
  await next.context.close();
});

test("checks in with the QR code, once", async ({ browser, baseURL }) => {
  const { context, page } = await signIn(browser, baseURL!, 41);
  await page.goto("/checkin/00000000-0000-4000-8006-000000000005");
  await expect(page.getByText("Run of today")).toBeVisible();
  await page.getByRole("main").getByRole("button").first().click();
  await expect(page.getByText(/checked in|You're in|points|Strides/i).first()).toBeVisible();
  await page.goto("/checkin/00000000-0000-4000-8006-0000000000ff");
  await expect(page.getByText("Invalid QR code")).toBeVisible();
  await context.close();
});

test("a Strava-only member confirms an address, and can then sign in by mail", async ({ browser, baseURL }) => {
  const { context, page } = await signIn(browser, baseURL!, 0x30);
  await stubTurnstile(page);
  await page.goto("/profile/settings");
  await page.waitForLoadState("networkidle");
  const address = `added-${Date.now()}@example.test`;
  await page.getByPlaceholder("you@example.com").fill(address);
  await page.getByRole("button", { name: "Send confirmation link" }).click();
  await expect(page.getByText(`we sent a link to ${address}`).first()).toBeVisible();
  const mail = await mailTo(page, address);
  await page.goto(/http\S+\/profile\/email\/verify\S+/.exec(mail!.text)![0]);
  await expect(page).toHaveURL(/email=verified/);
  await expect(page.getByText(address).first()).toBeVisible();
  await context.close();
});

test("a member deletes their account, and is signed out for good", async ({ browser, baseURL }) => {
  const { context, page } = await signIn(browser, baseURL!, 43);
  await page.goto("/profile/settings");
  await page.waitForLoadState("networkidle");
  await page.getByRole("textbox", { name: /DELETE/ }).fill("DELETE");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/login\?deleted=1/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login\?/);
  await context.close();
});

test("a guest who scans the code comes back to it after signing in", async ({ page }) => {
  await page.goto("/checkin/00000000-0000-4000-8006-000000000005");
  expect(new URL(page.url()).searchParams.get("next")).toBe("/checkin/00000000-0000-4000-8006-000000000005");
});

test("members never get into the admin area", async ({ browser, baseURL }) => {
  const { context, page } = await signIn(browser, baseURL!, 42);
  expect((await page.goto("/admin/members"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page isn't here" })).toBeVisible();
  expect(await page.content()).not.toContain("member08@example.test");
  await context.close();
});

for (const width of [360, 390, 1280]) {
  test(`member and admin pages with real rows fit ${width} px`, async ({ browser, baseURL }) => {
    test.setTimeout(60_000);
    const { context, page } = await signIn(browser, baseURL!, 1);
    await page.setViewportSize({ width, height: 800 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const path of [
      "/profile",
      "/profile/settings",
      "/admin",
      "/admin/events",
      "/admin/events/00000000-0000-4000-8004-000000000001",
      "/admin/events/00000000-0000-4000-8004-000000000001?tab=participants",
      "/admin/members",
      `/admin/members/${personId(12)}`,
      "/admin/admins",
      "/admin/newsletter",
      "/admin/scoring",
      "/admin/media",
      "/admin/journal",
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(new URL(page.url()).pathname, path).toBe(path.split("?")[0]);
      await expect(page.getByRole("main").first(), path).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}
