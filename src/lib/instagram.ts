import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { isE2ERequest } from "@/lib/e2e";
import { SITE_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The Instagram connection (Instagram API with Instagram login): one
 * professional account (@yrc_munich) linked from /admin/studio, so Studio
 * designs can be posted as feed posts or stories from the dashboard and the
 * Agent. Meta app setup and the full flow: docs/system/instagram.md.
 *
 * - Connect: /admin/studio/instagram/connect sends the admin to Instagram's
 *   consent screen; /admin/studio/instagram/callback swaps the code for a
 *   60-day token and stores it in `instagram_connection` (0020, service-role
 *   only). The OAuth `state` is an HMAC of the admin's user id and a time, so
 *   no cookie is needed.
 * - Refresh: the daily cron /api/cron/instagram-token renews the token once
 *   it is a week old (Instagram allows that after 24 hours).
 * - Publish: a JPEG URL (ImageKit) → media container → wait until FINISHED →
 *   media_publish. Feed images must be 4:5 to 1.91:1, so story-format
 *   designs go out as stories only.
 * - Meta's deauthorize and data-deletion callbacks (/api/instagram/…) drop
 *   the stored token.
 */

export const GRAPH = "https://graph.instagram.com/v27.0";
export const SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_comments",
  "instagram_business_manage_insights",
] as const;
export const CONNECT_PATH = "/admin/studio/instagram/connect";
export const CALLBACK_PATH = "/admin/studio/instagram/callback";
/** Posts a connected account may publish per rolling 24 hours (Meta's limit). */
export const DAILY_POST_LIMIT = 50;

export class InstagramError extends Error {}

export interface InstagramConnection {
  igUserId: string;
  username: string;
  tokenExpiresAt: string;
  connectedAt: string;
  refreshedAt: string | null;
}

type Stored = InstagramConnection & { accessToken: string };

export function instagramConfigured(): boolean {
  return Boolean(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET);
}

function appSecret(): string {
  const secret = process.env.INSTAGRAM_APP_SECRET;
  if (!secret) throw new InstagramError("Instagram isn't set up: INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET are missing.");
  return secret;
}

export function redirectUri(): string {
  return `${SITE_URL}${CALLBACK_PATH}`;
}

// OAuth state ----------------------------------------------------------------

const STATE_TTL_MS = 15 * 60_000;

function sign(value: string): string {
  return createHmac("sha256", appSecret()).update(`instagram-state:${value}`).digest("base64url");
}

/** A state value bound to this admin and the next 15 minutes. */
export function connectState(userId: string, now = Date.now()): string {
  const at = now.toString(36);
  return `${at}.${sign(`${userId}.${at}`)}`;
}

export function stateValid(state: string | null, userId: string, now = Date.now()): boolean {
  const [at, sig] = (state ?? "").split(".");
  if (!at || !sig) return false;
  const time = parseInt(at, 36);
  if (!Number.isFinite(time) || now - time > STATE_TTL_MS || time - now > 60_000) return false;
  const expected = Buffer.from(sign(`${userId}.${at}`));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function authorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID ?? "",
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(","),
    state,
    enable_fb_login: "0",
  });
  return `https://www.instagram.com/oauth/authorize?${params}`;
}

// HTTP ---------------------------------------------------------------------------

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new InstagramError("Instagram didn't answer. Try again in a minute.");
  }
  const body = (await response.json().catch(() => null)) as (T & { error?: { message?: string; error_user_msg?: string } }) | null;
  if (!response.ok || !body || body.error) {
    const reason = body?.error?.error_user_msg ?? body?.error?.message ?? `HTTP ${response.status}`;
    throw new InstagramError(`Instagram refused: ${reason}`);
  }
  return body;
}

const form = (values: Record<string, string>) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(values).toString(),
});

// Connect, refresh, disconnect -------------------------------------------------

/** The callback's code → a long-lived token and the account, stored. */
export async function connectWithCode(code: string, userId: string): Promise<InstagramConnection> {
  const short = await call<{ access_token?: string; data?: { access_token: string }[] }>(
    "https://api.instagram.com/oauth/access_token",
    form({
      client_id: process.env.INSTAGRAM_APP_ID ?? "",
      client_secret: appSecret(),
      grant_type: "authorization_code",
      redirect_uri: redirectUri(),
      code,
    }),
  );
  const shortToken = short.access_token ?? short.data?.[0]?.access_token;
  if (!shortToken) throw new InstagramError("Instagram sent no token back.");
  const long = await call<{ access_token: string; expires_in: number }>(
    `https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: appSecret(), access_token: shortToken })}`,
  );
  const me = await call<{ user_id?: string; id: string; username: string; account_type?: string }>(
    `${GRAPH}/me?${new URLSearchParams({ fields: "user_id,username,account_type", access_token: long.access_token })}`,
  );
  const row = {
    id: true,
    ig_user_id: me.user_id ?? me.id,
    username: me.username,
    access_token: long.access_token,
    token_expires_at: new Date(Date.now() + long.expires_in * 1000).toISOString(),
    connected_at: new Date().toISOString(),
    connected_by: userId,
    refreshed_at: null,
  };
  const { error } = await createAdminClient().from("instagram_connection").upsert(row);
  if (error) {
    console.error("instagram connect: store failed:", error.message);
    throw new InstagramError("Connected, but the connection couldn't be saved. Try again.");
  }
  return { igUserId: row.ig_user_id, username: row.username, tokenExpiresAt: row.token_expires_at, connectedAt: row.connected_at, refreshedAt: null };
}

async function stored(): Promise<Stored | null> {
  const { data, error } = await createAdminClient()
    .from("instagram_connection")
    .select("ig_user_id, username, access_token, token_expires_at, connected_at, refreshed_at")
    .eq("id", true)
    .maybeSingle();
  if (error) {
    console.error("instagram: load failed:", error.message);
    return null;
  }
  if (!data) return null;
  return {
    igUserId: data.ig_user_id,
    username: data.username,
    accessToken: data.access_token,
    tokenExpiresAt: data.token_expires_at,
    connectedAt: data.connected_at,
    refreshedAt: data.refreshed_at,
  };
}

/** The connected account (no token), or null. Not connected in e2e mode. */
export async function getConnection(): Promise<InstagramConnection | null> {
  if (await isE2ERequest()) return null;
  const row = await stored();
  if (!row) return null;
  return { igUserId: row.igUserId, username: row.username, tokenExpiresAt: row.tokenExpiresAt, connectedAt: row.connectedAt, refreshedAt: row.refreshedAt };
}

export async function disconnect(): Promise<void> {
  const { error } = await createAdminClient().from("instagram_connection").delete().eq("id", true);
  if (error) {
    console.error("instagram disconnect failed:", error.message);
    throw new InstagramError("The connection couldn't be removed. Try again.");
  }
}

/** Renews the token once it is a week old; "expired" when it ran out. */
export async function refreshToken(now = Date.now()): Promise<"none" | "fresh" | "refreshed" | "expired"> {
  const row = await stored();
  if (!row) return "none";
  if (Date.parse(row.tokenExpiresAt) <= now) return "expired";
  const last = Date.parse(row.refreshedAt ?? row.connectedAt);
  if (now - last < 7 * 24 * 3600_000) return "fresh";
  const next = await call<{ access_token: string; expires_in: number }>(
    `https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: row.accessToken })}`,
  );
  const { error } = await createAdminClient()
    .from("instagram_connection")
    .update({
      access_token: next.access_token,
      token_expires_at: new Date(now + next.expires_in * 1000).toISOString(),
      refreshed_at: new Date(now).toISOString(),
    })
    .eq("id", true);
  if (error) throw new InstagramError(`The renewed token wasn't saved: ${error.message}`);
  return "refreshed";
}

// Publishing -------------------------------------------------------------------

export type InstagramPlacement = "feed" | "story";

async function connected(): Promise<Stored> {
  if (await isE2ERequest()) throw new InstagramError("Instagram isn't connected in test mode.");
  const row = await stored();
  if (!row) throw new InstagramError("Instagram isn't connected yet. Connect it on /admin/studio first.");
  if (Date.parse(row.tokenExpiresAt) <= Date.now()) {
    throw new InstagramError("The Instagram connection expired. Connect it again on /admin/studio.");
  }
  return row;
}

/** Posts left in the rolling 24-hour window. */
export async function publishingQuota(): Promise<number | null> {
  const row = await connected();
  try {
    const body = await call<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(
      `${GRAPH}/${row.igUserId}/content_publishing_limit?${new URLSearchParams({ fields: "quota_usage,config", access_token: row.accessToken })}`,
    );
    const usage = body.data?.[0];
    if (!usage) return null;
    return (usage.config?.quota_total ?? DAILY_POST_LIMIT) - (usage.quota_usage ?? 0);
  } catch {
    return null;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Publishes one image (a public JPEG URL) as a feed post (with caption) or a
 * story. Returns the new media's id and its link.
 */
export async function publishImage({
  imageUrl,
  caption,
  placement,
}: {
  imageUrl: string;
  caption?: string;
  placement: InstagramPlacement;
}): Promise<{ mediaId: string; permalink: string | null; username: string }> {
  const row = await connected();
  const auth = { access_token: row.accessToken };
  const container = await call<{ id: string }>(
    `${GRAPH}/${row.igUserId}/media`,
    form({
      ...auth,
      image_url: imageUrl,
      ...(placement === "story" ? { media_type: "STORIES" } : caption ? { caption: caption.slice(0, 2200) } : {}),
    }),
  );
  // Images are usually ready at once; wait up to ~30 s.
  for (let attempt = 0; attempt < 10; attempt++) {
    const status = await call<{ status_code?: string }>(`${GRAPH}/${container.id}?${new URLSearchParams({ fields: "status_code", ...auth })}`);
    if (status.status_code === "FINISHED" || status.status_code === "PUBLISHED") break;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new InstagramError("Instagram couldn't process the image (it must be a JPEG under 8 MB, 4:5 to 1.91:1 for the feed).");
    }
    if (attempt === 9) throw new InstagramError("Instagram is still processing the image. Try publishing again in a minute.");
    await sleep(3000);
  }
  const media = await call<{ id: string }>(`${GRAPH}/${row.igUserId}/media_publish`, form({ ...auth, creation_id: container.id }));
  let permalink: string | null = null;
  try {
    permalink = (await call<{ permalink?: string }>(`${GRAPH}/${media.id}?${new URLSearchParams({ fields: "permalink", ...auth })}`)).permalink ?? null;
  } catch {
    // published; the link is a nice-to-have
  }
  return { mediaId: media.id, permalink, username: row.username };
}

// Meta's callbacks -------------------------------------------------------------

/**
 * A verified `signed_request` (deauthorize / data deletion) payload, or null.
 * Format: base64url(HMAC-SHA256(payload, app secret)) "." base64url(JSON).
 */
export function parseSignedRequest(value: string | null | undefined, secret = process.env.INSTAGRAM_APP_SECRET): { user_id?: string } | null {
  if (!value || !secret) return null;
  const [sig, payload] = value.split(".");
  if (!sig || !payload) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  const given = Buffer.from(sig.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as {
      algorithm?: string;
      user_id?: string | number;
    };
    if (data.algorithm && data.algorithm.toUpperCase() !== "HMAC-SHA256") return null;
    return { user_id: data.user_id == null ? undefined : String(data.user_id) };
  } catch {
    return null;
  }
}

/** Drops the stored token when Meta says that account removed the app. */
export async function forgetAccount(userId: string | undefined): Promise<void> {
  const row = await stored();
  if (!row) return;
  // Meta sends the app-scoped id; with a single connection, drop it whenever
  // the id is ours or unknown.
  if (userId && userId !== row.igUserId) console.warn("instagram: deauthorize for another id; dropping the one connection anyway");
  await disconnect();
}
