import fs from "node:fs/promises";
import os from "node:os";
import nodePath from "node:path";

import { expect, PNG, test, watchUploads } from "./fixtures";

/** Uploads into the media library: the real way, into the server's local bucket. */

test.beforeEach(async ({ page }) => {
  await page.goto("/admin/events/new");
  await expect(page.getByText("New event")).toBeVisible();
});

test("uploads a cover and fills in its path", async ({ page }) => {
  await page.getByTestId("cover-file").setInputFiles({ name: "night run.png", mimeType: "image/png", buffer: PNG });

  await expect(page.getByLabel("Cover image")).toHaveValue(/^\/YRC\/Events\/night-run_\w{10}\.png$/);
  await expect(page.getByText(/^Uploaded night-run_\w{10}\.png\.$/)).toBeVisible();
  // The Worker made a size of it, and the browser can show it.
  const preview = page.getByAltText("Cover preview");
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeTruthy();
  const answer = await page.request.get((await preview.getAttribute("src"))!);
  expect(answer.headers()["content-type"]).toBe("image/webp");
});

test("rejects a non-image file without uploading", async ({ page }) => {
  const uploads = watchUploads(page);
  await page.getByTestId("cover-file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await expect(page.getByText("Choose an image file (JPG, PNG, WebP…).")).toBeVisible();
  expect(uploads).toHaveLength(0);
});

test("a file that only pretends to be a photo is refused by the server", async ({ page }) => {
  await page.getByTestId("cover-file").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>".repeat(4)) });
  await expect(page.getByText(/^x\.png wasn't uploaded\. Only photos/)).toBeVisible();
  await expect(page.getByLabel("Cover image")).toHaveValue("");
});

test("someone who isn't an admin can't upload", async ({ browser, baseURL }) => {
  const stranger = await browser.newContext();
  const answer = await stranger.request.put(`${baseURL}/api/media?folder=/YRC/Events&name=x.png`, { data: PNG, headers: { origin: baseURL! } });
  expect(answer.status()).toBe(403);
  await stranger.close();
});

test("a clip goes out whole and in parts, without the place it was taken at", async ({ page, baseURL }) => {
  const clip = await fs.readFile("tests/fixtures/clip-with-place.mov");
  const stored = await page.request.put(`${baseURL}/api/media?folder=/YRC/Events&name=run.mov`, { data: clip, headers: { origin: baseURL! } });
  expect(stored.status()).toBe(200);
  const { path } = (await stored.json()) as { path: string };
  const whole = await page.request.get(`/media/video${path}`);
  expect(whole.headers()["content-type"]).toBe("video/mp4");
  const bytes = await whole.body();
  expect(bytes.length).toBe(clip.length);
  expect(bytes.toString("latin1")).not.toMatch(/48\.0001|secret note/);
  const part = await page.request.get(`/media/video${path}`, { headers: { range: "bytes=100-199" } });
  expect(part.status()).toBe(206);
  expect(part.headers()["content-range"]).toBe(`bytes 100-199/${clip.length}`);
  expect((await part.body()).equals(bytes.subarray(100, 200))).toBe(true);
  // The original itself has no address.
  for (const address of [path, `/media${path}`, `/media/original${path}`, `/media/w640/web${path}`]) {
    expect((await page.request.get(address)).status()).toBe(404);
  }
});

test("the path can still be typed by hand", async ({ page }) => {
  await page.getByLabel("Cover image").fill("/YRC/Community/IMG_2469.JPG");
  await expect(page.getByLabel("Cover image")).toHaveValue("/YRC/Community/IMG_2469.JPG");
});

test.describe("event gallery editor", () => {
  const galleryJson = (page: import("@playwright/test").Page) =>
    page.locator('input[type=hidden][name="gallery"]').inputValue();

  test("uploads photos into the gallery list", async ({ page }) => {
    await page.getByTestId("gallery-files").setInputFiles({ name: "finish.png", mimeType: "image/png", buffer: PNG });

    await expect(page.getByText("1 · image")).toBeVisible();
    await expect(page.getByText("Added 1 item. Save the event to publish.")).toBeVisible();
    expect(JSON.parse(await galleryJson(page))).toEqual([
      { src: expect.stringMatching(/^\/YRC\/Events\/Gallery\/finish_\w{10}\.png$/), type: "image" },
    ]);
  });

  test("a clip over the limit that can't be shrunk is refused with a reason", async ({ page }) => {
    const uploads = watchUploads(page);
    // 101 MB that isn't a real video: too big to send as it is, and nothing to re-encode.
    const big = nodePath.join(os.tmpdir(), `yrc-e2e-${Date.now()}.mov`);
    const handle = await fs.open(big, "w");
    await handle.truncate(101 * 1024 * 1024);
    await handle.close();
    try {
      await page.getByTestId("gallery-files").setInputFiles(big);
      await expect(page.getByText(/\(106 MB\) can't go up as it is and couldn't be converted here/)).toBeVisible();
      expect(uploads).toHaveLength(0);
    } finally {
      await fs.rm(big, { force: true });
    }
  });

  test("adds existing paths, captions, reorders and removes", async ({ page }) => {
    const path = page.getByLabel("Library path to add");
    await path.fill("/YRC/Events/x/IMG_1.jpg");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await path.fill("/YRC/Events/x/clip one.mov");
    await path.press("Enter");

    await expect(page.getByText("2 · video")).toBeVisible();
    await page.getByLabel("Caption for item 2").fill("Hill drills");
    await page.getByLabel("Poster image path for item 2").fill("/YRC/Events/x/clip-poster.jpg");
    await page.getByRole("button", { name: "Move item 2 earlier" }).click();
    expect(JSON.parse(await galleryJson(page))).toEqual([
      { src: "/YRC/Events/x/clip%20one.mov", type: "video", alt: "Hill drills", poster: "/YRC/Events/x/clip-poster.jpg" },
      { src: "/YRC/Events/x/IMG_1.jpg", type: "image" },
    ]);

    await page.getByRole("button", { name: "Remove item 1" }).click();
    expect(JSON.parse(await galleryJson(page))).toEqual([{ src: "/YRC/Events/x/IMG_1.jpg", type: "image" }]);
  });

  test("rejects a path that isn't a library path", async ({ page }) => {
    await page.getByLabel("Library path to add").fill("https://example.com/x.jpg");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText(/Paste a library path that starts with \//)).toBeVisible();
    expect(JSON.parse(await galleryJson(page))).toEqual([]);
  });

  test("a new event starts from the template body", async ({ page }) => {
    await expect(page.getByLabel("Overview (Markdown)")).toBeVisible();
    const body = await page.getByLabel("Explore the details (Markdown)").inputValue();
    for (const part of ["## The session", "## Meet & move", "- **07:45** ·", "## Pack your kit", "> Come for the run."]) {
      expect(body).toContain(part);
    }
  });
});

test.describe("the library", () => {
  for (const width of [360, 1280]) {
    test(`choosing a photo for a page at ${width} px`, async ({ page, baseURL }) => {
      const name = `lib-${width}`;
      for (const folder of ["/YRC", "/YRC/Library test"]) {
        await page.request.put(`${baseURL}/api/media?${new URLSearchParams({ folder, name: `${name}.png` })}`, { data: PNG, headers: { origin: baseURL! } });
      }
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/admin/media");
      await page.getByRole("region", { name: "Three ways to move with us" }).getByRole("button", { name: "Choose" }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Library test" }).click();
      await expect(dialog.getByRole("button", { name: "Library test" })).toHaveAttribute("aria-current", "page");
      await expect(dialog.getByRole("list", { name: "Folders" })).toHaveCount(0);
      await dialog.getByRole("searchbox").fill(name);
      const file = dialog.getByRole("list", { name: "Files" }).getByRole("button").first();
      await expect(file).toContainText(name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const box = (await dialog.boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= width).toBe(true);
      await file.click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(`input[value*="/YRC/Library test/${name}_"]`).first()).toBeVisible();
    });
  }

  for (const width of [360, 390, 1280]) {
    test(`the cover field chooses from it at ${width} px`, async ({ page, baseURL }) => {
      const name = `cover-${width}`;
      await page.request.put(`${baseURL}/api/media?${new URLSearchParams({ folder: "/YRC", name: `${name}.png` })}`, { data: PNG, headers: { origin: baseURL! } });
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole("button", { name: "Choose" }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("searchbox").fill(name);
      await dialog.getByRole("list", { name: "Files" }).getByRole("button", { name }).first().click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByLabel("Cover image")).toHaveValue(new RegExp(`^/YRC/${name}_\\w{10}\\.png$`));
    });

    test(`copying a path and removing a file at ${width} px`, async ({ page, baseURL }) => {
      const name = `gone-${width}`;
      const stored = await page.request.put(`${baseURL}/api/media?${new URLSearchParams({ folder: "/YRC/Library test", name: `${name}.png` })}`, { data: PNG, headers: { origin: baseURL! } });
      const { path } = (await stored.json()) as { path: string };
      expect((await page.request.get(`/media/w128${path}`)).headers()["content-type"]).toBe("image/webp");
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/admin/media");
      await page.getByRole("tab", { name: "Library" }).click();
      await page.getByRole("searchbox").fill(name);
      const file = page.getByRole("list", { name: "Files" }).getByRole("listitem").filter({ hasText: name });
      await expect(file.getByRole("button", { name: "Copy path" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Asked first: Cancel keeps it.
      await file.getByRole("button", { name: /^Remove / }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
      await expect(file).toHaveCount(1);
      await file.getByRole("button", { name: /^Remove / }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Remove for good" }).click();
      await expect(page.getByText(/^Removed gone-/)).toBeVisible();
      await expect(file).toHaveCount(0);
      expect((await page.request.get(`/media/w256${path}`)).headers()["content-type"]).not.toBe("image/webp");
    });
  }

  test("a file the site's code uses can't be removed", async ({ page, baseURL }) => {
    await page.request.put(`${baseURL}/api/media?${new URLSearchParams({ folder: "/YRC/Brand", name: "stays.png" })}`, { data: PNG, headers: { origin: baseURL! } });
    await page.goto("/admin/media");
    await page.getByRole("tab", { name: "Library" }).click();
    await page.getByRole("searchbox").fill("stays");
    const file = page.getByRole("list", { name: "Files" }).getByRole("listitem").filter({ hasText: "stays" }).first();
    await file.getByRole("button", { name: /^Remove / }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove for good" }).click();
    await expect(page.getByText(/It's still used: the site's own code/)).toBeVisible();
    await expect(file).toHaveCount(1);
  });
});
