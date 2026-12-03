import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Test-mode gating (src/lib/e2e.ts). The mode admits a fake admin, so every
 * way it could switch on by accident is checked here. The module reads
 * IS_PRODUCTION_SITE at import, so each case stubs env and re-imports.
 */

vi.mock("server-only", () => ({}));
const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined) }),
}));

// Spy on the comparison without changing it.
const compared: [Buffer, Buffer][] = [];
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  const timingSafeEqual = (a: Buffer, b: Buffer) => {
    compared.push([a, b]);
    return actual.timingSafeEqual(a, b);
  };
  return { ...actual, default: { ...actual, timingSafeEqual }, timingSafeEqual };
});

const SECRET = "local-e2e-secret-never-deploy-0001"; // 34 chars

const LOCAL = {
  YRC_E2E: "1",
  YRC_E2E_SECRET: SECRET,
  NEXT_PUBLIC_SITE_URL: "http://localhost:3100",
  VERCEL: "",
  VERCEL_ENV: "",
};

async function e2e(env: Partial<typeof LOCAL> = {}) {
  for (const [key, value] of Object.entries({ ...LOCAL, ...env })) vi.stubEnv(key, value);
  vi.resetModules();
  return import("@/lib/e2e");
}

beforeEach(() => {
  cookieJar.clear();
  compared.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("e2eConfigured", () => {
  it("is on locally with YRC_E2E=1 and a long secret", async () => {
    expect((await e2e()).e2eConfigured()).toBe(true);
  });

  it("needs YRC_E2E to be exactly 1", async () => {
    for (const flag of ["", "0", "true", "yes", " 1"]) {
      expect((await e2e({ YRC_E2E: flag })).e2eConfigured(), flag).toBe(false);
    }
  });

  it("needs a secret of at least 24 characters", async () => {
    expect((await e2e({ YRC_E2E_SECRET: "" })).e2eConfigured()).toBe(false);
    expect((await e2e({ YRC_E2E_SECRET: "x".repeat(23) })).e2eConfigured()).toBe(false);
    expect((await e2e({ YRC_E2E_SECRET: "x".repeat(24) })).e2eConfigured()).toBe(true);
  });

  it("is always off on any Vercel deployment", async () => {
    expect((await e2e({ VERCEL: "1" })).e2eConfigured()).toBe(false);
    expect((await e2e({ VERCEL: "1", VERCEL_ENV: "preview" })).e2eConfigured()).toBe(false);
    expect((await e2e({ VERCEL_ENV: "production" })).e2eConfigured()).toBe(false);
  });

  it("is always off when the site is the production origin", async () => {
    expect((await e2e({ NEXT_PUBLIC_SITE_URL: "https://yasrise.run" })).e2eConfigured()).toBe(false);
    expect((await e2e({ NEXT_PUBLIC_SITE_URL: "https://www.yasrise.run" })).e2eConfigured()).toBe(false);
    // No site URL means the production default.
    expect((await e2e({ NEXT_PUBLIC_SITE_URL: "" })).e2eConfigured()).toBe(false);
  });
});

describe("e2eCookieValid", () => {
  it("admits only the exact secret", async () => {
    const { e2eCookieValid } = await e2e();
    expect(e2eCookieValid(SECRET)).toBe(true);
    for (const value of [undefined, "", SECRET.slice(0, -1), `${SECRET}x`, SECRET.toUpperCase(), ` ${SECRET}`]) {
      expect(e2eCookieValid(value), String(value)).toBe(false);
    }
  });

  it("doesn't throw on multi-byte or very long values (fixed-length digests)", async () => {
    const { e2eCookieValid } = await e2e();
    // Same string length as the secret, different byte length.
    const multiByte = "é".repeat(SECRET.length);
    expect(() => e2eCookieValid(multiByte)).not.toThrow();
    expect(e2eCookieValid(multiByte)).toBe(false);
    expect(e2eCookieValid("x".repeat(100_000))).toBe(false);
  });

  it("compares in constant time over digests (timingSafeEqual on equal-length buffers)", async () => {
    const { e2eCookieValid } = await e2e();
    e2eCookieValid("short");
    e2eCookieValid(SECRET);
    expect(compared).toHaveLength(2);
    for (const [a, b] of compared) {
      expect(a.length).toBe(32); // SHA-256: no length leak
      expect(b.length).toBe(32);
    }
    // The raw secret never reaches the comparison.
    expect(compared.some(([a, b]) => a.toString() === SECRET || b.toString() === SECRET)).toBe(false);
  });

  it("admits nothing when the mode is off, even the right secret", async () => {
    expect((await e2e({ YRC_E2E: "" })).e2eCookieValid(SECRET)).toBe(false);
    expect((await e2e({ VERCEL: "1" })).e2eCookieValid(SECRET)).toBe(false);
    expect((await e2e({ NEXT_PUBLIC_SITE_URL: "https://yasrise.run" })).e2eCookieValid(SECRET)).toBe(false);
  });
});

describe("isE2ERequest", () => {
  it("reads the yrc-e2e cookie", async () => {
    const mode = await e2e();
    expect(mode.E2E_COOKIE).toBe("yrc-e2e");
    expect(await mode.isE2ERequest()).toBe(false);
    cookieJar.set("yrc-e2e", "wrong-wrong-wrong-wrong-wrong");
    expect(await mode.isE2ERequest()).toBe(false);
    cookieJar.set("yrc-e2e", SECRET);
    expect(await mode.isE2ERequest()).toBe(true);
  });

  it("is false with the right cookie when the mode is off", async () => {
    cookieJar.set("yrc-e2e", SECRET);
    expect(await (await e2e({ VERCEL: "1" })).isE2ERequest()).toBe(false);
  });

  it("uses fixed, obviously-fake identities", async () => {
    const { E2E_ADMIN } = await e2e();
    expect(E2E_ADMIN.email.endsWith(".test")).toBe(true);
    expect(E2E_ADMIN.userId).toMatch(/^[0-9a-f-]{36}$/);
  });
});
