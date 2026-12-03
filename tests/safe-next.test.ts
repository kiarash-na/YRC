import { describe, expect, it } from "vitest";

import { safeNext } from "@/lib/safe-next";

/**
 * How a browser would resolve the value as a Location header on the site —
 * the property that matters: the redirect must stay on our origin.
 */
const ORIGIN = "https://yasrise.run";
const resolvedOrigin = (value: string) => new URL(safeNext(value), `${ORIGIN}/auth/confirm`).origin;

describe("safeNext (open-redirect guard)", () => {
  it("keeps same-site paths, with query and hash", () => {
    for (const path of [
      "/",
      "/profile",
      "/events/long-run-20261208?register=1",
      "/login?next=%2Fevents%2Fx",
      "/journal/post#comments",
      "/events/caf%C3%A9",
    ]) {
      expect(safeNext(path)).toBe(path);
    }
  });

  it("falls back to /profile for missing values", () => {
    expect(safeNext(null)).toBe("/profile");
    expect(safeNext(undefined)).toBe("/profile");
    expect(safeNext("")).toBe("/profile");
  });

  it("rejects absolute and scheme URLs", () => {
    for (const value of [
      "https://evil.com",
      "http://evil.com/profile",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "evil.com",
      "profile",
      "mailto:a@b.c",
    ]) {
      expect(safeNext(value), value).toBe("/profile");
    }
  });

  it("rejects protocol-relative URLs", () => {
    for (const value of ["//evil.com", "//evil.com/profile", "///evil.com", "//"]) {
      expect(safeNext(value), value).toBe("/profile");
    }
  });

  it("rejects backslash variants browsers treat as //", () => {
    for (const value of ["/\\evil.com", "/\\/evil.com", "\\\\evil.com", "/x\\..\\..\\evil"]) {
      expect(safeNext(value), value).toBe("/profile");
    }
  });

  it("rejects control characters and whitespace (header splitting, tab/newline tricks)", () => {
    for (const value of [
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r\nSet-Cookie: x=1",
      "/profile\x00",
      "/profile\x7f",
      "/ /evil.com",
      "/ /evil.com",
      "/ ",
      "/﻿/evil.com",
    ]) {
      expect(safeNext(value), JSON.stringify(value)).toBe("/profile");
    }
  });

  it("leaves percent-encoded tricks as harmless same-origin paths", () => {
    // Browsers don't decode %2F / %5C / %09 in a Location path, so these
    // stay on the site; the guard needn't (and mustn't) decode them.
    for (const value of ["/%2F%2Fevil.com", "/%5Cevil.com", "/%09/evil.com", "/%0d%0aSet-Cookie:x"]) {
      expect(safeNext(value)).toBe(value);
      expect(resolvedOrigin(value)).toBe(ORIGIN);
    }
    // A once-decoded "//evil.com" (what searchParams.get returns for
    // ?next=%2F%2Fevil.com) is rejected.
    expect(safeNext(new URLSearchParams("next=%2F%2Fevil.com").get("next"))).toBe("/profile");
    expect(safeNext(new URLSearchParams("next=%2F%5Cevil.com").get("next"))).toBe("/profile");
  });

  it("never resolves to another origin", () => {
    const attempts = [
      "//evil.com",
      "/\\evil.com",
      "/..//evil.com",
      "/.%2e/%2f/evil.com",
      "https:evil.com",
      "/\t\\evil.com",
      "/@evil.com",
      "/:@evil.com",
    ];
    for (const value of attempts) {
      expect(resolvedOrigin(value), value).toBe(ORIGIN);
    }
  });
});
