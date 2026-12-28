import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sign-in", () => ({ whoIs: vi.fn() }));
vi.mock("@/lib/e2e", () => ({ E2E_COOKIE: "x", e2eCookieValid: () => false }));
const { config } = await import("@/proxy");

/** "/admin/:path*" is /admin and everything below it. */
const matches = (path: string) =>
  config.matcher.some((entry) => new RegExp(`^${entry.replace("/:path*", "(/.*)?")}$`).test(path));

describe("proxy", () => {
  it("stays away from the cached public pages: with it, none of them gets into the page cache", () => {
    for (const path of ["/", "/events", "/events/some-run", "/about", "/community", "/journal", "/journal/post", "/terms"]) expect(matches(path), path).toBe(false);
  });

  it("guards the member and admin pages, and prolongs the sign-in at /login", () => {
    for (const path of ["/admin", "/admin/members/1", "/profile", "/profile/settings", "/checkin/x", "/login"]) expect(matches(path), path).toBe(true);
  });
});
