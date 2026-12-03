import { describe, expect, it } from "vitest";

import {
  availabilityNote,
  isFewSpots,
  mineAfterRegister,
  parseCancelRpc,
  parseRegisterRpc,
  registerCta,
  registerState,
  registrationErrorMessage,
  shouldNotifyAfterCancel,
  spotsLeft,
  toAvailabilityMap,
  toMyRegistrationMap,
  waitlistMessage,
  weekStatusLabel,
  type Availability,
} from "@/lib/registration-state";

const avail = (capacity: number | null, confirmed = 0, waitlisted = 0): Availability => ({
  capacity,
  confirmed,
  waitlisted,
});

describe("spotsLeft", () => {
  it("is unlimited without a capacity or counts", () => {
    expect(spotsLeft(avail(null, 40))).toBeNull();
    expect(spotsLeft(null)).toBeNull();
    expect(spotsLeft(undefined)).toBeNull();
  });
  it("counts the waitlist against free spots (it is served first)", () => {
    expect(spotsLeft(avail(20, 12))).toBe(8);
    expect(spotsLeft(avail(20, 18, 1))).toBe(1);
    expect(spotsLeft(avail(20, 19, 4))).toBe(0);
  });
  it("never goes below zero (admin overrides can overfill)", () => {
    expect(spotsLeft(avail(10, 12))).toBe(0);
  });
});

describe("registerState + labels", () => {
  it("unlimited capacity: plain Register, no note (as before)", () => {
    const state = registerState(null, avail(null, 30));
    expect(state).toEqual({ kind: "open", spotsLeft: null, capacity: null });
    expect(registerCta(state)).toBe("Register");
    expect(availabilityNote(state)).toBeNull();
    expect(registerState(undefined, undefined)).toEqual({ kind: "open", spotsLeft: null, capacity: null });
  });

  it("capacity with room: 'x of y spots left'", () => {
    const state = registerState(null, avail(20, 12));
    expect(registerCta(state)).toBe("Register");
    expect(availabilityNote(state)).toBe("8 of 20 spots left");
    expect(isFewSpots(state)).toBe(false);
  });

  it("three or fewer: 'Only n spots left'", () => {
    expect(availabilityNote(registerState(null, avail(20, 17)))).toBe("Only 3 spots left");
    expect(availabilityNote(registerState(null, avail(20, 18)))).toBe("Only 2 spots left");
    const one = registerState(null, avail(20, 19));
    expect(availabilityNote(one)).toBe("Only 1 spot left");
    expect(isFewSpots(one)).toBe(true);
    expect(availabilityNote(registerState(null, avail(20, 16)))).toBe("4 of 20 spots left");
  });

  it("full: Join the waitlist + how many are waiting", () => {
    const state = registerState(null, avail(20, 20, 3));
    expect(state).toEqual({ kind: "full", waitlisted: 3 });
    expect(registerCta(state)).toBe("Join the waitlist");
    expect(availabilityNote(state)).toBe("Event is full — 3 on the waitlist");
    expect(availabilityNote(registerState(null, avail(20, 20, 0)))).toBe(
      "Event is full — be first on the waitlist",
    );
    expect(isFewSpots(state)).toBe(false);
  });

  it("the member's own registration wins over the counts", () => {
    expect(registerState({ status: "confirmed" }, avail(20, 20, 5))).toEqual({ kind: "registered" });
    const waiting = registerState({ status: "waitlisted", position: 3 }, avail(20, 20, 5));
    expect(waiting).toEqual({ kind: "waitlisted", position: 3 });
    expect(availabilityNote(waiting)).toBeNull();
  });
});

describe("waitlistMessage", () => {
  it("names the place and promises an email when the member has one", () => {
    expect(waitlistMessage(3, true)).toBe("You're #3 on the waitlist — we'll email you if a spot opens.");
  });
  it("doesn't promise an email to Strava-only accounts", () => {
    expect(waitlistMessage(1, false)).toBe("You're #1 on the waitlist — you'll move up automatically if a spot opens.");
  });
  it("copes with an unknown place", () => {
    expect(waitlistMessage(null, true)).toBe("You're on the waitlist — we'll email you if a spot opens.");
  });
});

describe("weekStatusLabel (weekly dropdown)", () => {
  it("marks booked, waitlisted and full weeks", () => {
    expect(weekStatusLabel({ status: "confirmed" }, avail(10, 10))).toBe("✓ booked");
    expect(weekStatusLabel({ status: "waitlisted", position: 2 }, avail(10, 10, 4))).toBe("waitlist #2");
    expect(weekStatusLabel({ status: "waitlisted", position: null }, null)).toBe("waitlist");
    expect(weekStatusLabel(null, avail(10, 10))).toBe("full");
  });
  it("says nothing for open weeks", () => {
    expect(weekStatusLabel(null, avail(10, 2))).toBeNull();
    expect(weekStatusLabel(null, null)).toBeNull();
  });
});

describe("RPC rows → maps", () => {
  it("reads get_event_availability rows defensively", () => {
    expect(
      toAvailabilityMap([
        { event_id: "a", capacity: 20, confirmed: 5, waitlisted: 0 },
        { event_id: "b", capacity: null, confirmed: "7", waitlisted: null },
        { capacity: 3 },
        null,
      ]),
    ).toEqual({
      a: { capacity: 20, confirmed: 5, waitlisted: 0 },
      b: { capacity: null, confirmed: 7, waitlisted: 0 },
    });
    expect(toAvailabilityMap(null)).toEqual({});
    expect(toAvailabilityMap({ event_id: "a" })).toEqual({});
  });

  it("reads get_my_registrations rows", () => {
    expect(
      toMyRegistrationMap([
        { event_id: "a", status: "confirmed", waitlist_position: null },
        { event_id: "b", status: "waitlisted", waitlist_position: 4 },
        { event_id: "c", status: "waitlisted", waitlist_position: null },
      ]),
    ).toEqual({
      a: { status: "confirmed" },
      b: { status: "waitlisted", position: 4 },
      c: { status: "waitlisted", position: null },
    });
    expect(toMyRegistrationMap(undefined)).toEqual({});
  });
});

describe("parseRegisterRpc", () => {
  it("maps each status", () => {
    expect(parseRegisterRpc({ status: "registered", position: null, promoted: 0 })).toEqual({
      status: "registered",
      position: null,
      promoted: 0,
    });
    expect(parseRegisterRpc({ status: "waitlisted", position: 3, promoted: 0 })).toEqual({
      status: "waitlisted",
      position: 3,
      promoted: 0,
    });
    expect(parseRegisterRpc({ status: "registered", position: null, promoted: 2 }).promoted).toBe(2);
    expect(parseRegisterRpc({ status: "closed" })).toEqual({ status: "closed", position: null, promoted: 0 });
    expect(parseRegisterRpc({ status: "not_authenticated" }).status).toBe("not_authenticated");
    expect(parseRegisterRpc({ status: "no_profile" }).status).toBe("no_profile");
  });
  it("treats anything else as an error", () => {
    expect(parseRegisterRpc(null).status).toBe("error");
    expect(parseRegisterRpc({ status: "nope" }).status).toBe("error");
    expect(parseRegisterRpc("registered").status).toBe("error");
  });
});

describe("parseCancelRpc + promotion emails", () => {
  it("notifies when the function reports promotions", () => {
    const result = parseCancelRpc({ status: "unregistered", promoted: 1 });
    expect(result).toEqual({ status: "unregistered", promoted: 1 });
    expect(shouldNotifyAfterCancel(result)).toBe(true);
  });
  it("skips the email sweep when nobody moved up", () => {
    expect(shouldNotifyAfterCancel(parseCancelRpc({ status: "unregistered", promoted: 0 }))).toBe(false);
  });
  it("runs the (idempotent) sweep when the count isn't reported", () => {
    const result = parseCancelRpc({ status: "unregistered" });
    expect(result.promoted).toBeNull();
    expect(shouldNotifyAfterCancel(result)).toBe(true);
  });
  it("never notifies for closed / failed cancels", () => {
    expect(shouldNotifyAfterCancel(parseCancelRpc({ status: "closed" }))).toBe(false);
    expect(parseCancelRpc({ status: "weird" }).status).toBe("error");
    expect(shouldNotifyAfterCancel(parseCancelRpc(undefined))).toBe(false);
  });
});

describe("action results → UI", () => {
  it("turns a register result into the member's registration", () => {
    expect(mineAfterRegister({ status: "registered", availability: null })).toEqual({ status: "confirmed" });
    expect(mineAfterRegister({ status: "waitlisted", position: 2, availability: null })).toEqual({
      status: "waitlisted",
      position: 2,
    });
    expect(mineAfterRegister({ status: "closed" })).toBeNull();
  });
  it("words the failures for people", () => {
    expect(registrationErrorMessage("closed", "register")).toBe("Registration for this event has closed.");
    expect(registrationErrorMessage("closed", "unregister")).toMatch(/already happened/);
    expect(registrationErrorMessage("error", "register")).toMatch(/Try again/);
    expect(registrationErrorMessage("no_profile", "register")).toMatch(/profile/);
    expect(registrationErrorMessage("registered", "register")).toBeNull();
  });
});
