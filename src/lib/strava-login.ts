import { member, SERVER } from "@/db/access";
import { getProfile } from "@/db/members";
import { createStravaMember, findByAthlete, saveStravaLink, type StravaKeys } from "@/db/strava";
import { isOn } from "@/db/switches";
import { stravaProfileFields, syntheticStravaEmail } from "@/lib/member-account";
import { STRAVA_DEAUTHORIZE_URL, STRAVA_TOKEN_URL } from "@/lib/strava-api";

/** Everything that asks Strava for keys or gives them back, without cookies and redirects. */

export interface StravaAthlete {
  id: number;
  firstname?: string | null;
  lastname?: string | null;
  profile?: string | null;
  profile_medium?: string | null;
  city?: string | null;
  country?: string | null;
}

export interface StravaAnswer {
  athlete: StravaAthlete;
  keys: StravaKeys;
}

/** The code from Strava for the member's keys. Null when Strava says no, or is switched off. */
export async function exchangeCode(code: string): Promise<StravaAnswer | null> {
  const { STRAVA_CLIENT_ID: id, STRAVA_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret || !(await isOn("strava"))) return null;
  try {
    const res = await fetch(STRAVA_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: id, client_secret: secret, code, grant_type: "authorization_code" }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      access_token: string;
      refresh_token: string;
      expires_at: number;
      scope?: string;
      athlete?: StravaAthlete;
    };
    if (!data.athlete?.id) return null;
    return {
      athlete: data.athlete,
      keys: {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: new Date(data.expires_at * 1000).toISOString(),
        scope: data.scope ?? "read",
      },
    };
  } catch {
    return null;
  }
}

/** Puts a Strava account on a member who is signed in. A number of somebody else stays theirs. */
export async function linkStrava(profileId: string, { athlete, keys }: StravaAnswer): Promise<"ok" | "taken" | "failed"> {
  try {
    const current = await getProfile(member(profileId), profileId);
    // Fills blanks from Strava, never overwrites what the member set.
    return await saveStravaLink(SERVER, profileId, athlete.id, stravaProfileFields(current, athlete, { keepPhoto: true }), keys);
  } catch (error) {
    console.error("linkStrava failed:", error instanceof Error ? error.message : error);
    return "failed";
  }
}

/** The member of a Strava account, made on the first visit. Null when that failed. */
export async function memberOfAthlete({ athlete, keys }: StravaAnswer): Promise<{ id: string } | "account" | "profile"> {
  let known: string | null = null;
  try {
    known = await findByAthlete(SERVER, athlete.id);
    if (known) {
      // Strava fills blanks and refreshes the photo; a name or place the
      // member or an admin edited stays as they set it.
      const current = await getProfile(SERVER, known);
      const saved = await saveStravaLink(SERVER, known, athlete.id, stravaProfileFields(current, athlete), keys);
      return saved === "ok" ? { id: known } : "profile";
    }
    const id = await createStravaMember(SERVER, syntheticStravaEmail(athlete.id), athlete.id, stravaProfileFields(null, athlete), keys);
    if (id) return { id };
    // Two tabs at once: the other one made the member.
    const made = await findByAthlete(SERVER, athlete.id);
    return made ? { id: made } : "account";
  } catch (error) {
    console.error("memberOfAthlete failed:", error instanceof Error ? error.message : error);
    return known ? "profile" : "account";
  }
}

/** A new key for an old one, from Strava. "revoked": the member ended our access there. */
export async function renewKeys(refreshToken: string): Promise<StravaKeys | "revoked" | "failed"> {
  const { STRAVA_CLIENT_ID: id, STRAVA_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret || !(await isOn("strava"))) return "failed";
  try {
    const res = await fetch(STRAVA_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: id, client_secret: secret, grant_type: "refresh_token", refresh_token: refreshToken }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 400 || res.status === 401) return "revoked";
    if (!res.ok) return "failed";
    const body = (await res.json()) as { access_token?: string; refresh_token?: string; expires_at?: number } | null;
    if (!body?.access_token || !body.refresh_token || typeof body.expires_at !== "number") return "failed";
    return {
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      expires_at: new Date(body.expires_at * 1000).toISOString(),
    };
  } catch {
    return "failed";
  }
}

/** Ends our access at Strava (best effort, never throws). */
export async function revokeStrava(keys: StravaKeys): Promise<void> {
  try {
    if (!(await isOn("strava"))) return;
    let accessToken = keys.access_token;
    if (!(Date.parse(keys.expires_at) > Date.now() + 60_000)) {
      const renewed = await renewKeys(keys.refresh_token);
      if (typeof renewed === "string") throw new Error(`renewing the key: ${renewed}`);
      accessToken = renewed.access_token;
    }
    const res = await fetch(STRAVA_DEAUTHORIZE_URL, {
      method: "POST",
      body: new URLSearchParams({ access_token: accessToken }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`deauthorize answered ${res.status}`);
  } catch (error) {
    console.error("Ending the Strava access failed:", (error as Error).message);
  }
}
