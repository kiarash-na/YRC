/**
 * Lifetimes of the Supabase auth cookies (listed on /terms#cookies).
 * @supabase/ssr gives every cookie a 400-day Max-Age, including the PKCE
 * code verifiers an email login link needs. A verifier is useless once the
 * link has expired, so it is capped to the link's lifetime and deleted as
 * soon as the member is signed in. The session cookie itself is untouched.
 */

/**
 * Lifetime of an email login link. Equals Supabase Auth's email OTP expiry
 * (Auth → Providers → Email): keep the two in sync.
 */
export const EMAIL_LINK_TTL_SECONDS = 3600;

const CODE_VERIFIER = /-code-verifier$/;

/** True for the PKCE verifier cookies (`sb-…-code-verifier`, `…-flow-…-code-verifier`, `…-flows-code-verifier`). */
export function isCodeVerifierCookie(name: string): boolean {
  return CODE_VERIFIER.test(name);
}

/**
 * Cookie options with a verifier's Max-Age capped to EMAIL_LINK_TTL_SECONDS.
 * Removals (Max-Age 0) and every other cookie are returned unchanged.
 */
export function capAuthCookie<T extends { maxAge?: number } | undefined>(name: string, options: T): T {
  if (!options || !isCodeVerifierCookie(name)) return options;
  if (typeof options.maxAge !== "number" || options.maxAge <= EMAIL_LINK_TTL_SECONDS) return options;
  return { ...options, maxAge: EMAIL_LINK_TTL_SECONDS };
}

/** Deletes every PKCE verifier cookie (after a successful sign-in). */
export function clearPkceVerifierCookies(store: {
  getAll: () => { name: string }[];
  delete: (name: string) => unknown;
}): void {
  for (const { name } of store.getAll()) {
    if (isCodeVerifierCookie(name)) store.delete(name);
  }
}
