import { expect, mockImageKit, PNG, test } from "./fixtures";

/**
 * The admin Agent end to end: browser → server action → tool loop → tools,
 * on the scripted mock model (src/lib/agent/e2e-fixtures.ts). No tokens.
 */

const composer = (page: import("@playwright/test").Page) => page.getByPlaceholder("Ask the Agent…");

async function ask(page: import("@playwright/test").Page, text: string) {
  await composer(page).fill(text);
  await composer(page).press("Enter");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/admin/agent");
  await expect(page.getByRole("heading", { name: "Agent" })).toBeVisible();
});

test("answers using a read-only tool, with no confirmation", async ({ page }) => {
  await ask(page, "show me the upcoming events");
  await expect(page.getByText("Upcoming events:")).toBeVisible();
  await expect(page.getByRole("link", { name: "/events/loop-of-love" })).toBeVisible();
  await expect(page.getByText("list events", { exact: true })).toBeVisible(); // tool chip
  await expect(page.getByText(/Confirm (this change|\d changes)/)).toHaveCount(0);
});

test("asks before a change and runs it on Confirm", async ({ page }) => {
  await ask(page, 'create an event called "E2E Night Run"');
  const card = page.getByText("Confirm this change").locator("..");
  await expect(card.getByText('Create event "E2E Night Run"')).toBeVisible();
  await expect(composer(page)).toHaveCount(0); // placeholder switches while waiting

  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("E2E Night Run").last()).toBeVisible();
  await expect(page.getByRole("link", { name: "/events/e2e-night-run" })).toBeVisible();
  await expect(page.getByText("Confirm this change")).toHaveCount(0);
});

test("Cancel declines the change and the model is told", async ({ page }) => {
  await ask(page, 'create an event called "Never Made"');
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Okay, I didn't run create_event.")).toBeVisible();
  await expect(page.getByRole("link", { name: "/events/never-made" })).toHaveCount(0);
});

test("approving only one of two changes", async ({ page }) => {
  await ask(page, "make two changes");
  await expect(page.getByText("Confirm 2 changes")).toBeVisible();
  await page.getByRole("button", { name: "Only this" }).first().click();
  await expect(page.getByRole("link", { name: "/events/alpha-run" })).toBeVisible();
  await expect(page.getByText("Okay, I didn't run create_event.")).toBeVisible();
});

test("the model picker reaches the server and is remembered", async ({ page }) => {
  const picker = page.getByLabel("Model");
  await expect(picker).toHaveValue("auto");
  for (const id of [
    "anthropic/claude-haiku-5.5",
    "anthropic/claude-sonnet-5.5",
    "google/gemini-3.8-flash",
    "deepseek/deepseek-v4.1-flash",
    "deepseek/deepseek-v4-pro",
  ]) {
    await picker.selectOption(id);
    await ask(page, "which model are you?");
    await expect(page.getByText(`Running on ${id}.`)).toBeVisible();
  }
  await page.reload();
  await expect(page.getByLabel("Model")).toHaveValue("deepseek/deepseek-v4-pro");
});

test("Auto sends quick tasks to Haiku and writing to Sonnet", async ({ page }) => {
  await expect(page.getByLabel("Model")).toHaveValue("auto");
  await ask(page, "which model are you?");
  await expect(page.getByText("Running on anthropic/claude-haiku-5.5.")).toBeVisible();
  await expect(page.getByTestId("agent-ran-on")).toHaveText("Auto picked Claude Haiku 5.5 (a quick task)");
  await ask(page, "which model would write a journal post?");
  await expect(page.getByText("Running on anthropic/claude-sonnet-5.5.")).toBeVisible();
  await expect(page.getByTestId("agent-ran-on")).toContainText("Claude Sonnet 5.5");
});

test("a model failure shows an error and keeps the chat usable", async ({ page }) => {
  await ask(page, "crash please");
  await expect(page.getByText("The agent failed. Check the server logs.")).toBeVisible();
  await ask(page, "which model are you?");
  await expect(page.getByText(/^Running on /)).toBeVisible();
});

test("New chat clears the conversation", async ({ page }) => {
  await ask(page, "hello");
  await expect(page.getByText(/^Mock agent\./)).toBeVisible();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.getByText(/^Mock agent\./)).toHaveCount(0);
});

test("an attached photo is uploaded, shown as a chip and sent with the message", async ({ page }) => {
  const uploads = await mockImageKit(page, "/YRC/Events/agent-cover_e2e.png");
  await page.getByTestId("agent-image-file").setInputFiles({ name: "cover photo (1).png", mimeType: "image/png", buffer: PNG });
  const chips = page.getByRole("list", { name: "Attached files" });
  await expect(chips.getByRole("button", { name: "Remove agent-cover_e2e.png" })).toBeVisible();
  expect(uploads).toHaveLength(1);
  expect(uploads[0].body).toContain("public_e2e_dummy");
  expect(uploads[0].body).toContain('name="signature"');
  expect(uploads[0].body).toContain("cover-photo-1.png"); // safe file name, no spaces or brackets

  // A photo alone can be sent; the bubble shows it, not its path.
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/^Mock agent\./)).toBeVisible();
  await expect(page.getByText("/YRC/Events/agent-cover_e2e.png")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Attached files" })).toHaveCount(1); // in the sent message
});

test("a GPX route can be attached (test mode stores nothing)", async ({ page }) => {
  await page
    .getByTestId("agent-image-file")
    .setInputFiles({ name: "route.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from("<gpx></gpx>") });
  await expect(page.getByText("GPX · 12.3 km")).toBeVisible();
});

test("drafts a new event from a dump and creates it on Confirm", async ({ page }) => {
  await mockImageKit(page, "/YRC/Events/agent-cover_e2e.png");
  await page.getByTestId("agent-image-file").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("button", { name: "Remove agent-cover_e2e.png" })).toBeVisible();
  await ask(page, "Please draft the event from this: trail run, Kochel, 16 Jan, 14 km, 20 spots");

  const draft = page.getByTestId("event-draft");
  await expect(draft.getByRole("heading", { name: "Sunrise Trail Morning" })).toBeVisible();
  await expect(draft.getByText("Sat 16 Jan 2027")).toBeVisible();
  await expect(draft.getByText("Trail run", { exact: true })).toBeVisible(); // label → category slug → label
  await expect(draft.getByText("08:15 · 120 min")).toBeVisible(); // "8:15" normalized
  await expect(draft.getByText("20 (then a waitlist)")).toBeVisible();
  await expect(draft.getByText("/events/sunrise-trail-morning-20270116")).toBeVisible();
  await expect(draft.getByText(/1 gallery video has no poster image/)).toBeVisible(); // an issue, not a blocker
  await draft.getByText("Explore the details").click();
  await expect(draft.getByText("Join us for")).toBeVisible();

  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("link", { name: "/events/sunrise-trail-morning-20270116" })).toBeVisible();
  await expect(page.getByTestId("event-draft")).toHaveCount(0);
});

test("replying to a draft instead of confirming gets a revised draft", async ({ page }) => {
  await ask(page, "draft the event");
  await expect(page.getByTestId("event-draft").getByRole("heading", { name: "Sunrise Trail Morning" })).toBeVisible();
  const reply = page.getByPlaceholder("Reply to change it, or confirm above");
  await reply.fill('Nice, but call it "Moonlight Trail"');
  await reply.press("Enter");

  await expect(page.getByText("Got it, revising.")).toBeVisible();
  await expect(page.getByTestId("event-draft").getByRole("heading", { name: "Moonlight Trail" })).toBeVisible();
  await expect(page.getByTestId("event-draft")).toHaveCount(1);
  // The first draft wasn't run: shown as "not run", not as a failure.
  await expect(page.getByTitle("Not run")).toHaveCount(1);
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("link", { name: "/events/moonlight-trail-20270116" })).toBeVisible();
});

test("an invalid draft goes back to the model, never to the admin", async ({ page }) => {
  await ask(page, "bad draft please");
  await expect(page.getByText(/create_event failed: start_time must be a time as HH:MM/)).toBeVisible();
  await expect(page.getByText(/Confirm (this change|\d changes)/)).toHaveCount(0);
});

test("an edit to an existing event shows before and after", async ({ page }) => {
  await ask(page, "fix the trail session");
  const card = page.getByTestId("event-changes");
  await expect(card.getByText("Trail Session")).toBeVisible();
  await expect(card.getByText("Start time")).toBeVisible();
  await expect(card.getByText("08:30")).toBeVisible();
  await expect(card.getByText("08:00", { exact: true })).toBeVisible();
  await expect(card.getByText("Gallery: 1 → 2")).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("link", { name: "/events/trail-session-20270109" })).toBeVisible();
});

/** Server actions POST to the page; `lose` sends the request but drops the answer. */
async function breakServer(page: import("@playwright/test").Page, how: "lose-answer" | "offline") {
  await page.route("**/admin/agent", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (how === "lose-answer") await route.fetch();
    await route.abort();
  });
}

test("a lost answer after Confirm never offers the same change again", async ({ page }) => {
  await ask(page, 'create an event called "Lost Answer Run"');
  await expect(page.getByText("Confirm this change")).toBeVisible();
  await breakServer(page, "lose-answer");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText(/may or may not have been saved/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm" })).toHaveCount(0);
  // Marked as maybe done (not "not run"), and the next message carries on.
  await expect(page.getByTitle("May have run")).toHaveCount(1);
  await page.unroute("**/admin/agent");
  await ask(page, "list events please");
  await expect(page.getByText(/may or may not have been saved/)).toHaveCount(0);
  await expect(page.getByTitle("May have run")).toHaveCount(1);
});

test("a message that never reached the server goes back into the composer", async ({ page }) => {
  await breakServer(page, "offline");
  await ask(page, "list events please");
  await expect(page.getByText(/couldn't be reached/)).toBeVisible();
  await expect(composer(page)).toHaveValue("list events please");
});

test("reads the mailboxes and replies after Confirm", async ({ page }) => {
  await ask(page, "check mail");
  await expect(page.getByText(/info@yasrise\.run: \(new\)/)).toBeVisible();
  await ask(page, "reply to lena");
  const email = page.getByTestId("email-preview");
  await expect(email).toBeVisible();
  await expect(email.getByText("Hi Lena,", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();
});

test("drafts a journal post and saves it on Confirm (test mode writes nothing)", async ({ page }) => {
  await ask(page, "write a journal post about Saturday");
  const card = page.getByTestId("journal-preview");
  await expect(card).toBeVisible();
  await expect(card.getByText("New post · draft")).toBeVisible();
  await expect(card.getByRole("heading", { name: "Long Run Along the Isar" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText(/Draft saved: Long Run Along the Isar/)).toBeVisible();
});

test("shows a designed poster before saving it", async ({ page }) => {
  await ask(page, "make a poster for the long run");
  const card = page.getByTestId("design-preview");
  await expect(card).toBeVisible();
  const image = card.getByRole("img", { name: "The design" });
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1080);
  await expect(card.getByText(/Sunday long run: 18 km/)).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText(/Design saved: \/YRC\/Studio\//)).toBeVisible();
});

for (const width of [360, 390]) {
  test(`mail, journal and design cards fit a ${width} px phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const [message, id] of [
      ["reply to lena", "email-preview"],
      ["journal post please", "journal-preview"],
      ["make a poster", "design-preview"],
    ] as const) {
      await ask(page, message);
      await expect(page.getByTestId(id)).toBeVisible();
      expect(await overflow(), message).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "Cancel" }).click();
    }
  });

  test(`the draft and before/after cards fit a ${width} px phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await ask(page, "draft the event");
    await expect(page.getByTestId("event-draft")).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Cancel" }).click();
    await ask(page, "fix the trail session");
    await expect(page.getByTestId("event-changes")).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
}

test.describe("without the e2e cookie", () => {
  test("the admin area still requires login", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto("/admin/agent");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fagent/);
    await context.close();
  });
});
