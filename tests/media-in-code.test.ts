import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it, vi } from "vitest";

import { mediaKey } from "@/lib/media";
import { SITE_MEDIA_SLOTS } from "@/lib/site-media";

vi.mock("server-only", () => ({}));

/** Files the code itself shows can't be removed in the library, so the library has to know them. */
it("knows every media path that stands in the code", async () => {
  const { standsInCode } = await import("@/lib/media-library");
  const defaults = new Set(SITE_MEDIA_SLOTS.flatMap((slot) => slot.defaults.flatMap((item) => [mediaKey(item.src), item.poster ? mediaKey(item.poster) : null])));
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name) && !name.includes("e2e"));
  const unknown = files.flatMap((name) =>
    [...readFileSync(join("src", name), "utf8").matchAll(/["'`](\/YRC\/[^"'`$…[]+\.(?:jpe?g|png|webp|heic|mp4|mov|m4v))["'`]/gi)]
      .map((match) => match[1])
      // Examples in comments and hints.
      .filter((path) => !["/YRC/x.jpg", "/YRC/My%20run/a.jpg", "/YRC/Events/poster.jpg"].includes(path))
      .filter((path) => !defaults.has(mediaKey(path)) && !standsInCode(mediaKey(path)!))
      .map((path) => `${name}: ${path}`),
  );
  expect(unknown).toEqual([]);
});
