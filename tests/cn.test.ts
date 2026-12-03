import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { cn } from "@/lib/utils";

/** The --text-<name> font-size tokens in globals.css (not the --line-height/--letter-spacing parts). */
const TOKENS = [
  ...new Set(
    [...readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8").matchAll(/--text-([a-z0-9-]+?)\s*:/g)]
      .map((m) => m[1])
      .filter((name) => !name.includes("--")),
  ),
];

describe("cn (project type scale)", () => {
  it("finds the type scale in globals.css", () => {
    expect(TOKENS).toEqual(expect.arrayContaining(["hero", "display", "h1", "h4", "body", "body-small", "caption"]));
  });

  it("knows every --text-* token as a font size (keep src/lib/utils.ts in step with globals.css)", () => {
    for (const token of TOKENS) {
      // A colour after a size must not drop the size…
      expect(cn(`text-${token}`, "text-yrc-accent"), token).toBe(`text-${token} text-yrc-accent`);
      // …and two sizes must merge to the last one.
      expect(cn("text-sm", `text-${token}`), token).toBe(`text-${token}`);
      expect(cn(`text-${token}`, "text-lg"), token).toBe("text-lg");
    }
  });

  it("still merges stock utilities and conditionals", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
    expect(cn("a", false, null, undefined, { b: true, c: false }, ["d"])).toBe("a b d");
    expect(cn("text-h1 md:text-hero", "md:text-display")).toBe("text-h1 md:text-display");
  });
});
