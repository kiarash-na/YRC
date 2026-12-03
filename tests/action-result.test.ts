import { describe, expect, it } from "vitest";

import { GENERIC_ERROR, dbErrorMessage } from "@/lib/action-result";

// Shapes as PostgREST returns them (code + Postgres message).
const uniqueSlug = {
  code: "23505",
  message: 'duplicate key value violates unique constraint "events_slug_key"',
};
const distanceCheck = {
  code: "23514",
  message: 'new row for relation "events" violates check constraint "events_distance_km_check"',
};
const seatTrigger = { code: "P0001", message: "Maximum of 3 admins allowed" };

describe("dbErrorMessage", () => {
  it("maps Postgres codes to plain sentences without leaking internals", () => {
    for (const error of [uniqueSlug, distanceCheck, seatTrigger, { code: "22P02", message: 'invalid input syntax for type uuid: "x"' }]) {
      const text = dbErrorMessage(error);
      expect(text).not.toBe(GENERIC_ERROR);
      expect(text).not.toMatch(/events|constraint|admins|uuid|"/);
    }
    expect(dbErrorMessage(uniqueSlug)).toBe("That already exists.");
    expect(dbErrorMessage({ code: "23502", message: "null value" })).toBe("A required field is empty.");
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
        { code: "23514", message: 'violates check constraint "events_duration_minutes_check"' },
        overrides,
      ),
    ).toBe("Some value isn't allowed.");
  });

  it("ignores inherited object keys as constraint names", () => {
    expect(dbErrorMessage({ code: "23514", message: 'violates check constraint "constructor"' })).toBe(
      "One of the values isn't allowed.",
    );
  });

  it("falls back to a generic sentence", () => {
    expect(dbErrorMessage({ code: "42501", message: "permission denied for table events" })).toBe(GENERIC_ERROR);
    expect(dbErrorMessage({ message: "fetch failed" })).toBe(GENERIC_ERROR);
    expect(dbErrorMessage(null)).toBe(GENERIC_ERROR);
    expect(dbErrorMessage(undefined)).toBe(GENERIC_ERROR);
  });
});
