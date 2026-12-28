import { env, waitUntil } from "cloudflare:workers";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { magicLink } from "better-auth/plugins";
import { z } from "zod";

import { SERVER } from "@/db/access";
import { isBlockedNow, noteSignIn } from "@/db/members";
import { LOGIN_MAIL_FROM, loginMail } from "@/lib/login-mail";
import { resend } from "@/lib/resend";
import { SITE_URL } from "@/lib/site";

/**
 * Sign-in: a link by mail, or Strava (src/app/(auth)/auth/callback/strava).
 * Better Auth keeps the sessions and the links. It has no address of its own
 * on the site: our routes and the login form ask it from inside.
 */

const DAY = 60 * 60 * 24;

/** Sign-in lasts this long after the last visit. */
export const SESSION_DAYS = 400;
/** The link in the login mail. */
export const EMAIL_LINK_TTL_SECONDS = 3600;

/** Starts a session for a member the server already knows. No address, so nobody can call it from outside. */
const startSession = {
  id: "start-session",
  endpoints: {
    startSession: createAuthEndpoint({ method: "POST", body: z.object({ userId: z.string() }) }, async (ctx) => {
      const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
      if (!user) throw new APIError("NOT_FOUND");
      const session = await ctx.context.internalAdapter.createSession(user.id);
      if (!session) throw new APIError("FORBIDDEN");
      await setSessionCookie(ctx, { session, user });
      return ctx.json({ ok: true });
    }),
  },
} satisfies BetterAuthPlugin;

function createAuth() {
  return betterAuth({
    appName: "YRC",
    baseURL: SITE_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    trustedOrigins: [SITE_URL],
    telemetry: { enabled: false },
    // "info" would write addresses into the log.
    logger: { level: "warn" },
    advanced: {
      cookiePrefix: "yrc",
      database: {
        generateId: () => crypto.randomUUID(),
        // Session and member in one question.
        joins: true,
        // Or every new instance of the Worker first reads the plan of all
        // tables, 30 questions. tests/db/sign-in.test.ts compares them.
        validateSchema: false,
      },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      backgroundTasks: { handler: (promise) => waitUntil(promise) },
    },
    // No copy of the session in a cookie: a block or a sign-out counts at once.
    session: { expiresIn: SESSION_DAYS * DAY, updateAge: DAY, cookieCache: { enabled: false } },
    user: {
      additionalFields: {
        // Our own time, so one question answers who it is and whether they are blocked.
        bannedUntil: { type: "string", required: false, input: false, fieldName: "banned_until" },
      },
    },
    verification: { storeIdentifier: "hashed" },
    // Per network. A whole group checks in from one, so these are wide; the
    // pause per address is in src/lib/sign-in.ts.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 300,
      customRules: {
        "/sign-in/magic-link": { window: 60, max: 100 },
        "/magic-link/verify": { window: 60, max: 200 },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => ((await isBlockedNow(SERVER, session.userId)) ? false : undefined),
          after: async (session) => noteSignIn(SERVER, session.userId),
        },
      },
    },
    plugins: [
      startSession,
      magicLink({
        expiresIn: EMAIL_LINK_TTL_SECONDS,
        storeToken: "hashed",
        sendMagicLink: async ({ email, token, metadata }) => {
          const known = metadata?.known === true;
          const url = new URL("/auth/confirm", SITE_URL);
          url.searchParams.set("token_hash", token);
          url.searchParams.set("type", known ? "magiclink" : "signup");
          if (typeof metadata?.next === "string") url.searchParams.set("next", metadata.next);
          const { error } = await resend("login").emails.send({
            from: LOGIN_MAIL_FROM,
            to: [email],
            ...loginMail(known ? "login" : "signup", url.toString()),
          });
          if (error) throw new Error(`login mail not sent: ${error.name}`);
        },
      }),
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

/** Made on first use: the database isn't there while the module loads. */
export function auth() {
  return (instance ??= createAuth());
}

export function resetAuthForTests(): void {
  instance = undefined;
}
