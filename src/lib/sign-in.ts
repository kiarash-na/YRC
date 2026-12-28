import { createHash } from "node:crypto";

import { SERVER } from "@/db/access";
import { claimPause, dropOlderLinks, loginState, releasePause } from "@/db/members";
import { auth } from "@/lib/auth";
import { SYNTHETIC_EMAIL_RE } from "@/lib/participants";
import { SITE_URL } from "@/lib/site";
import { NOT_CHECKED, passedTurnstile } from "@/lib/turnstile";

/** The steps of signing in, without anything of the framework around them. */

export type SendLoginEmailResult = { status: "sent" } | { status: "error"; message: string };

/** Pause between two login mails to one address. */
const PAUSE_SECONDS = 60;

const error = (message: string): SendLoginEmailResult => ({ status: "error", message });
const FAILED = "Couldn't send the login email. Try again in a minute.";

/** Only what Better Auth needs of a request: who asks, and from which network. */
function plain(headers: Headers): Headers {
  const out = new Headers();
  for (const name of ["cookie", "cf-connecting-ip", "user-agent"]) {
    const value = headers.get(name);
    if (value) out.set(name, value);
  }
  return out;
}

/** Sends the link. The account of a new address is made when the link is opened. */
export async function requestLoginLink(input: string, next: string, token: string | null, headers: Headers): Promise<SendLoginEmailResult> {
  const email = input.trim().toLowerCase().slice(0, 200);
  // Strava members have an invented address that receives nothing. A link for
  // one would only take it away from that athlete.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || SYNTHETIC_EMAIL_RE.test(email)) return error("Enter a valid email address.");
  if (!(await passedTurnstile(token, headers.get("cf-connecting-ip")))) return error(NOT_CHECKED);

  const state = await loginState(SERVER, email);
  if (state === "blocked") return error(FAILED);

  const key = `login-mail:${createHash("sha256").update(email).digest("hex")}`;
  const wait = await claimPause(SERVER, key, PAUSE_SECONDS);
  if (wait) return error(`A login link was just sent. Check your inbox, or request another in ${wait}s.`);

  const asked = plain(headers);
  asked.delete("cookie");
  asked.set("content-type", "application/json");
  asked.set("origin", SITE_URL);
  const answer = await auth().handler(
    new Request(`${SITE_URL}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: asked,
      body: JSON.stringify({ email, metadata: { next, known: state === "known" } }),
    }),
  );
  if (answer.ok) {
    // Only now: a mail that fails must not end the link somebody already has.
    await dropOlderLinks(SERVER, email).catch((cause) => console.error("dropOlderLinks failed:", cause instanceof Error ? cause.message : cause));
    return { status: "sent" };
  }
  await releasePause(SERVER, key);
  if (answer.status === 429) return error("Too many attempts. Wait a minute and try again.");
  if (answer.status === 400) return error("Enter a valid email address.");
  console.error("requestLoginLink failed:", answer.status);
  return error(FAILED);
}

/** Opens the link of a mail. The cookies of the new session, or null when the link is used up, old or wrong. */
export async function openLoginLink(token: string, headers: Headers): Promise<string[] | null> {
  const url = new URL("/api/auth/magic-link/verify", SITE_URL);
  url.search = new URLSearchParams({ token, callbackURL: "/ok", errorCallbackURL: "/failed" }).toString();
  const answer = await auth().handler(new Request(url, { headers: plain(headers) }));
  const target = answer.headers.get("location");
  if (!target || new URL(target, SITE_URL).pathname !== "/ok") return null;
  return answer.headers.getSetCookie();
}

/** Signs in a member we already know. Null when they are blocked. */
export async function startSessionFor(userId: string, headers: Headers): Promise<string[] | null> {
  try {
    const answer = await auth().api.startSession({ body: { userId }, headers: plain(headers), returnHeaders: true });
    return answer.headers.getSetCookie();
  } catch (cause) {
    console.error("startSessionFor failed:", cause instanceof Error ? cause.message : cause);
    return null;
  }
}

export interface SignedIn {
  id: string;
  email: string;
}

/** Who asks. `cookies` is there when the visit prolongs the session or a dead cookie has to go. */
export async function whoIs(headers: Headers, prolong = false): Promise<{ user: SignedIn | null; cookies: string[] }> {
  if (!headers.get("cookie")?.includes("yrc.session_token")) return { user: null, cookies: [] };
  const answer = await auth().api.getSession({
    headers: plain(headers),
    query: { disableRefresh: !prolong },
    returnHeaders: true,
  });
  const user = answer.response?.user;
  const blocked = Boolean(user?.bannedUntil && Date.parse(user.bannedUntil) > Date.now());
  return {
    user: user && !blocked ? { id: user.id, email: user.email } : null,
    cookies: answer.headers.getSetCookie(),
  };
}

/** The cookies that end the session in this browser. */
export async function endedSession(headers: Headers): Promise<string[]> {
  if (!headers.get("cookie")?.includes("yrc.session_token")) return [];
  const answer = await auth().api.signOut({ headers: plain(headers), returnHeaders: true });
  return answer.headers.getSetCookie();
}

/** A redirect that carries cookies along. */
export function redirectWith(path: string, cookies: readonly string[]): Response {
  const headers = new Headers({ location: path, "cache-control": "no-store" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 307, headers });
}
