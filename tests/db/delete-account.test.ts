import { expect, it, vi } from "vitest";

import { member, SERVER } from "@/db/access";
import { saveStravaLink } from "@/db/strava";
import { setSwitch } from "@/db/switches";

import { addMember, query, withDatabase } from "../helpers/db";

const me = vi.hoisted(() => ({ id: "" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: vi.fn() }), headers: async () => new Headers() }));
vi.mock("@/lib/event-emails", () => ({ notifyPromotions: vi.fn() }));
vi.mock("@/lib/current-member", () => ({
  currentMember: async () => ({ id: me.id, email: "strava-55@strava.yasrise.run", as: member(me.id) }),
}));
const { deleteMyAccount } = await import("@/lib/actions/account");

withDatabase();

it("deleting the own account ends the access at Strava, with the key read before the delete", async () => {
  me.id = await addMember("Leaves");
  const fields = { first_name: "Ada", last_name: "", avatar_url: null, city: null, country: null };
  await saveStravaLink(SERVER, me.id, 55, fields, { access_token: "the-key", refresh_token: "r", expires_at: "2099-01-01T00:00:00Z", scope: "read" });
  await setSwitch(SERVER, "strava", true);
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    calls.push(`${init?.method} ${String(url)} ${String(init?.body)}`);
    return Response.json({});
  });
  expect(await deleteMyAccount("DELETE")).toMatchObject({ ok: true });
  vi.unstubAllGlobals();
  expect(calls).toEqual(["POST https://www.strava.com/oauth/deauthorize access_token=the-key"]);
  expect(await query(`SELECT 1 FROM "user" WHERE id = ?`, me.id)).toEqual([]);
});
