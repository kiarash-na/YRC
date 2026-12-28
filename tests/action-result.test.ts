import { describe, expect, it } from "vitest";

import { GENERIC_ERROR, dbErrorMessage } from "@/lib/action-result";

// Messages as D1 returns them.
const failed = (what: string, code: string) => new Error(`D1_ERROR: ${what}: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_${code})`);
const uniqueSlug = failed("UNIQUE constraint failed: events.slug", "UNIQUE");
const distanceCheck = failed("CHECK constraint failed: events_distance_km_check", "CHECK");
const seatTrigger = failed("Maximum of 3 admins allowed", "TRIGGER");
const wrongType = failed("cannot store TEXT value in INTEGER column events.capacity", "DATATYPE");

describe("dbErrorMessage", () => {
  it("maps database errors to plain sentences without leaking internals", () => {
    for (const error of [uniqueSlug, distanceCheck, seatTrigger, wrongType]) {
      const text = dbErrorMessage(error);
      expect(text).not.toBe(GENERIC_ERROR);
      expect(text).not.toMatch(/events|constraint|admins|uuid|"/);
    }
    expect(dbErrorMessage(uniqueSlug)).toBe("That already exists.");
    expect(dbErrorMessage(failed("NOT NULL constraint failed: events.title", "NOTNULL"))).toBe("A required field is empty.");
  });

  it("uses a kind override", () => {
    expect(dbErrorMessage(uniqueSlug, { unique: "That slug is already taken." })).toBe(
      "That slug is already taken.",
    );
    expect(dbErrorMessage(seatTrigger, { raised: "All 3 admin seats are taken." })).toBe(
      "All 3 admin seats are taken.",
    );
  });

  it("prefers a constraint override over the kind", () => {
    const overrides = {
      check: "Some value isn't allowed.",
      events_distance_km_check: "Distance must be more than 0 km.",
    };
    expect(dbErrorMessage(distanceCheck, overrides)).toBe("Distance must be more than 0 km.");
    expect(
      dbErrorMessage(
        failed("CHECK constraint failed: events_duration_minutes_check", "CHECK"),
        overrides,
      ),
    ).toBe("Some value isn't allowed.");
  });

  it("ignores inherited object keys as constraint names", () => {
    expect(dbErrorMessage(failed("CHECK constraint failed: constructor", "CHECK"))).toBe(
      "One of the values isn't allowed.",
    );
  });

  it("falls back to a generic sentence", () => {
    expect(dbErrorMessage(new Error("D1_ERROR: no such table: events: SQLITE_ERROR"))).toBe(GENERIC_ERROR);
    expect(dbErrorMessage({ message: "fetch failed" })).toBe(GENERIC_ERROR);
    expect(dbErrorMessage(null)).toBe(GENERIC_ERROR);
    expect(dbErrorMessage(undefined)).toBe(GENERIC_ERROR);
  });
});
