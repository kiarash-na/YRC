import { test as base, expect, type ConsoleMessage, type Page } from "@playwright/test";

import { E2E_SECRET } from "../playwright.config";

/** A test whose browser carries the e2e admin cookie. */
export const test = base.extend({
  context: async ({ context, baseURL }, provide) => {
    await context.addCookies([{ name: "yrc-e2e", value: E2E_SECRET, url: baseURL! }]);
    await provide(context);
  },
  // Typing before React took over the page would be lost: goto() and reload() wait for it.
  page: async ({ page }, provide) => {
    const ready = () =>
      page.waitForFunction(() => {
        // The loading boxes have no fields, which isn't the same as being ready.
        if (document.querySelector('[role=status][aria-label="Loading"]')) return false;
        const fields = [...document.querySelectorAll("main :is(input:not([type=hidden]), textarea, button)")];
        return fields.every((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")));
      });
    for (const name of ["goto", "reload"] as const) {
      const plain = page[name].bind(page) as (...args: unknown[]) => ReturnType<Page["goto"]>;
      page[name] = (async (...args: unknown[]) => {
        const response = await plain(...args);
        if (new URL(page.url()).pathname.startsWith("/admin")) await ready();
        return response;
      }) as never;
    }
    await provide(page);
  },
});

export { expect };

/** A PNG of 8×6, for upload tests. */
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWM4YKmNFTEMpAQAJ7Y2wXJOXcEAAAAASUVORK5CYII=",
  "base64",
);

/** The local bucket starts empty: photos get a drawn stand-in, clips a 404. */
export const isMissingClip = (message: ConsoleMessage) => message.location().url.includes("/media/video/");

/** The names of the files this page uploads, from now on. */
export function watchUploads(page: Page): string[] {
  const names: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/media" && request.method() === "PUT") names.push(url.searchParams.get("name") ?? "");
  });
  return names;
}
