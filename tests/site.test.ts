import { afterEach, describe, expect, it, vi } from "vitest";

import { isRealSite } from "@/lib/real-site";
import { forHost } from "../worker/for-host";

/** src/lib/site.ts reads the environment once, at import. */
async function site(env: { YRC_BUILD?: string; TEST_SITE_URL?: string }) {
  vi.stubEnv("YRC_BUILD", env.YRC_BUILD ?? "");
  vi.stubEnv("TEST_SITE_URL", env.TEST_SITE_URL ?? "");
  vi.resetModules();
  return import("@/lib/site");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("SITE_URL", () => {
  it("is always yasrise.run in a build of main", async () => {
    expect((await site({ YRC_BUILD: "main", TEST_SITE_URL: "https://test.example" })).SITE_URL).toBe("https://yasrise.run");
  });

  it("is the test address in every other build, never the real one", async () => {
    expect((await site({ YRC_BUILD: "test", TEST_SITE_URL: "https://test.example/" })).SITE_URL).toBe("https://test.example");
    expect((await site({ YRC_BUILD: "test" })).SITE_URL).toBe("http://localhost:3000");
    expect((await site({})).IS_PRODUCTION_SITE).toBe(false);
  });
});

describe("the real site needs the build of main and its own host", () => {
  it("nothing else counts", () => {
    expect(isRealSite("yasrise.run", "main")).toBe(true);
    for (const host of ["www.yasrise.run", "yrc.example.workers.dev", "yasrise.run.evil.example", "localhost"]) {
      expect(isRealSite(host, "main"), host).toBe(false);
    }
    expect(isRealSite("yasrise.run", "test")).toBe(false);
    expect(isRealSite("yasrise.run", undefined)).toBe(false);
  });
});

describe("forHost", () => {
  const page = () => new Response("page", { status: 201, headers: { "cache-control": "s-maxage=5" } });

  it("leaves the real site alone", () => {
    const response = page();
    expect(forHost(new Request("https://yasrise.run/"), response, "main")).toBe(response);
  });

  it("marks every other host noindex and keeps the rest", async () => {
    const response = forHost(new Request("https://yrc.example.workers.dev/events"), page(), "main");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(response.headers.get("cache-control")).toBe("s-maxage=5");
    expect([response.status, await response.text()]).toEqual([201, "page"]);
  });

  it("answers its own robots.txt off the real host, not the cached one", async () => {
    const url = "/robots.txt";
    const open = () => new Response("Allow: /");
    expect(await forHost(new Request("https://yrc.example.workers.dev" + url), open(), "main").text()).toContain("Disallow: /\n");
    expect(await forHost(new Request("https://yasrise.run" + url), open(), "main").text()).toBe("Allow: /");
  });
});
