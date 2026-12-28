import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { SERVER } from "@/db/access";
import { maintainEvents, listEvents } from "@/db/events";
import { memberList, seatOf } from "@/db/members";
import { eventAvailability } from "@/db/registrations";

import { query, withDatabase } from "../helpers/db";

withDatabase("sample-data");

describe("invented data", () => {
  it("loads, and has the cases the pages need", async () => {
    const people = await memberList(SERVER);
    expect(people).toHaveLength(60);
    expect(people.filter((p) => p.is_admin)).toHaveLength(3);
    expect(people.filter((p) => p.email === null)).toHaveLength(13);
    expect(people.filter((p) => p.banned_until)).toHaveLength(1);
    expect(await listEvents()).toHaveLength(25);
    expect(await query(`PRAGMA foreign_key_check`)).toEqual([]);
    const [full] = await query<{ id: string }>(`SELECT id FROM events WHERE slug = 'full-with-waitlist'`);
    expect(await eventAvailability([full.id])).toMatchObject([{ capacity: 5, confirmed: 5, waitlisted: 9 }]);
    expect(await seatOf(SERVER, people.find((p) => p.first_name === "Ben")!.id)).not.toBeNull();
    // The two series already have their six dates.
    expect(await maintainEvents(SERVER)).toEqual({ over: 0, opened: [] });
  });

  it("has only invented addresses and ids", () => {
    const text = readdirSync("sample-data").map((file) => readFileSync(`sample-data/${file}`, "utf8")).join("\n");
    const addresses = text.match(/[\w.+-]+@[\w.-]+\w/g) ?? [];
    expect(addresses.filter((a) => !/@example\.test$|^strava-9900\d\d@strava\.yasrise\.run$|^info@yasrise\.run$/.test(a))).toEqual([]);
    expect((text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/g) ?? []).filter((id) => !id.startsWith("00000000-"))).toEqual([]);
  });
});
