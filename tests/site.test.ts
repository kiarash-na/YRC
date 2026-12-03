import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * src/lib/site.ts reads the environment once, at import — so each case
 * stubs the variables, re-imports the module fresh, and restores after.
 */
async function site(env: { NEXT_PUBLIC_SITE_URL?: string; VERCEL_ENV?: string; VERCEL?: string }) {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", env.NEXT_PUBLIC_SITE_URL ?? "");
  vi.stubEnv("VERCEL_ENV", env.VERCEL_ENV ?? "");
  vi.stubEnv("VERCEL", env.VERCEL ?? "");
  vi.resetModules();
  return import("@/lib/site");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("SITE_URL (canonical origin)", () => {
  it("defaults to production", async () => {
    expect((await site({})).SITE_URL).toBe("https://yasrise.run");
  });

  it("follows NEXT_PUBLIC_SITE_URL, without a trailing slash", async () => {
    expect((await site({ NEXT_PUBLIC_SITE_URL: "https://localhost:3001/" })).SITE_URL).toBe("https://localhost:3001");
    expect((await site({ NEXT_PUBLIC_SITE_URL: "https://yasrise.run" })).SITE_URL).toBe("https://yasrise.run");
  });
});

describe("IS_PRODUCTION_SITE (indexability)", () => {
  it("is on for Vercel production, whatever SITE_URL says (www/apex mismatch can't de-index)", async () => {
    expect((await site({ VERCEL: "1", VERCEL_ENV: "production" })).IS_PRODUCTION_SITE).toBe(true);
    expect(
      (await site({ VERCEL: "1", VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://yrc.vercel.app" }))
        .IS_PRODUCTION_SITE,
    ).toBe(true);
  });

  it("is off for Vercel previews, even when they carry the production URL or none", async () => {
    for (const url of ["https://yasrise.run", "https://www.yasrise.run", "", "https://yrc-git-devp.vercel.app"]) {
      expect((await site({ VERCEL: "1", VERCEL_ENV: "preview", NEXT_PUBLIC_SITE_URL: url })).IS_PRODUCTION_SITE, url).toBe(
        false,
      );
    }
    expect((await site({ VERCEL: "1", VERCEL_ENV: "development" })).IS_PRODUCTION_SITE).toBe(false);
  });

  it("is off for local dev and e2e servers", async () => {
    for (const url of ["https://localhost:3001", "http://localhost:3100", "http://127.0.0.1:3000"]) {
      expect((await site({ NEXT_PUBLIC_SITE_URL: url })).IS_PRODUCTION_SITE, url).toBe(false);
    }
  });

  it("is on off-Vercel only for the exact production origin", async () => {
    expect((await site({ NEXT_PUBLIC_SITE_URL: "https://yasrise.run" })).IS_PRODUCTION_SITE).toBe(true);
    expect((await site({ NEXT_PUBLIC_SITE_URL: "https://www.yasrise.run/" })).IS_PRODUCTION_SITE).toBe(true);
    for (const url of [
      "http://yasrise.run",
      "https://yasrise.run.evil.example",
      "https://evil.example/https://yasrise.run",
      "https://dev.yasrise.run",
      "https://yasrise.running",
    ]) {
      expect((await site({ NEXT_PUBLIC_SITE_URL: url })).IS_PRODUCTION_SITE, url).toBe(false);
    }
  });
});
