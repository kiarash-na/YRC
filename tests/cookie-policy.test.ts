import { describe, expect, it, vi } from "vitest";

import {
  EMAIL_LINK_TTL_SECONDS,
  capAuthCookie,
  clearPkceVerifierCookies,
  isCodeVerifierCookie,
} from "@/lib/supabase/cookie-policy";

const SSR_DEFAULT = { path: "/", sameSite: "lax" as const, httpOnly: false, maxAge: 400 * 24 * 60 * 60, secure: true };
const VERIFIERS = [
  "sb-abcdefgh-auth-token-code-verifier",
  "sb-abcdefgh-auth-token-flow-3f2a-code-verifier",
  "sb-abcdefgh-auth-token-flows-code-verifier",
];

describe("auth cookie lifetimes", () => {
  it("recognises the PKCE verifier cookies only", () => {
    for (const name of VERIFIERS) expect(isCodeVerifierCookie(name), name).toBe(true);
    for (const name of ["sb-abcdefgh-auth-token", "sb-abcdefgh-auth-token.0", "strava_oauth_state", "code-verifier-x"]) {
      expect(isCodeVerifierCookie(name), name).toBe(false);
    }
  });

  it("caps a verifier's 400-day Max-Age to the email link lifetime", () => {
    expect(EMAIL_LINK_TTL_SECONDS).toBe(3600);
    for (const name of VERIFIERS) {
      expect(capAuthCookie(name, SSR_DEFAULT)).toEqual({ ...SSR_DEFAULT, maxAge: 3600 });
    }
    // The input isn't mutated.
    expect(SSR_DEFAULT.maxAge).toBe(400 * 24 * 60 * 60);
  });

  it("leaves the session cookie, removals and short lifetimes alone", () => {
    expect(capAuthCookie("sb-abcdefgh-auth-token", SSR_DEFAULT)).toBe(SSR_DEFAULT);
    const removal = { ...SSR_DEFAULT, maxAge: 0 };
    expect(capAuthCookie(VERIFIERS[0], removal)).toBe(removal);
    const short = { ...SSR_DEFAULT, maxAge: 600 };
    expect(capAuthCookie(VERIFIERS[0], short)).toBe(short);
    expect(capAuthCookie(VERIFIERS[0], undefined)).toBeUndefined();
  });

  it("deletes every verifier after a sign-in, and nothing else", () => {
    const names = ["sb-abcdefgh-auth-token", ...VERIFIERS, "strava_oauth_next"];
    const store = { getAll: () => names.map((name) => ({ name })), delete: vi.fn() };
    clearPkceVerifierCookies(store);
    expect(store.delete.mock.calls.map(([name]) => name)).toEqual(VERIFIERS);
  });
});
