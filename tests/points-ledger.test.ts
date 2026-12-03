import { describe, expect, it } from "vitest";

import {
  actionLabel,
  ADMIN_ADJUSTMENT,
  formatPoints,
  isLedgerOnlyAction,
  ledgerEntryView,
  parsePointsAdjustment,
} from "@/lib/points-ledger";

describe("actions", () => {
  it("treats admin_adjustment as ledger-only", () => {
    expect(isLedgerOnlyAction(ADMIN_ADJUSTMENT)).toBe(true);
    expect(isLedgerOnlyAction("event_attendance")).toBe(false);
  });

  it("labels known and unknown keys", () => {
    expect(actionLabel("event_attendance")).toBe("Event check-in");
    expect(actionLabel("admin_adjustment")).toBe("Adjustment");
    expect(actionLabel("challenge_completed")).toBe("Challenge completed");
    expect(actionLabel("toString")).toBe("ToString");
    expect(actionLabel("")).toBe("Points");
  });

  it("signs points with a real minus", () => {
    expect(formatPoints(10)).toBe("+10");
    expect(formatPoints(-5)).toBe("−5");
    expect(formatPoints(0)).toBe("0");
  });
});

describe("parsePointsAdjustment", () => {
  const ok = { direction: "add", amount: "25", note: "Marshal at the 10K" };

  it("accepts add and deduct", () => {
    expect(parsePointsAdjustment(ok)).toEqual({ ok: true, points: 25, note: "Marshal at the 10K" });
    expect(parsePointsAdjustment({ ...ok, direction: "deduct" })).toEqual({
      ok: true,
      points: -25,
      note: "Marshal at the 10K",
    });
  });

  it("needs a direction", () => {
    expect(parsePointsAdjustment({ ...ok, direction: null }).ok).toBe(false);
    expect(parsePointsAdjustment({ ...ok, direction: "double" }).ok).toBe(false);
  });

  it("needs a whole number from 1 to 10,000", () => {
    for (const amount of ["0", "-5", "1.5", "10001", "", "abc", "1e3", null, 7]) {
      expect(parsePointsAdjustment({ ...ok, amount }).ok).toBe(false);
    }
    expect(parsePointsAdjustment({ ...ok, amount: " 10000 " })).toMatchObject({ ok: true, points: 10000 });
    expect(parsePointsAdjustment({ ...ok, amount: "1" })).toMatchObject({ ok: true, points: 1 });
  });

  it("needs a reason of up to 300 characters, whitespace collapsed", () => {
    expect(parsePointsAdjustment({ ...ok, note: "   " }).ok).toBe(false);
    expect(parsePointsAdjustment({ ...ok, note: undefined }).ok).toBe(false);
    expect(parsePointsAdjustment({ ...ok, note: "x".repeat(301) }).ok).toBe(false);
    expect(parsePointsAdjustment({ ...ok, note: "x".repeat(300) }).ok).toBe(true);
    expect(parsePointsAdjustment({ ...ok, note: "  Late\n\nfix  " })).toMatchObject({ note: "Late fix" });
  });
});

describe("ledgerEntryView", () => {
  it("shows a manual deduction with its note and admin", () => {
    const view = ledgerEntryView(
      {
        id: "1",
        action_key: "admin_adjustment",
        points: -5,
        note: " Duplicate check-in ",
        created_by: "admin-1",
        created_at: "2026-12-02T23:30:00Z",
        events: null,
      },
      new Map([["admin-1", "Kia R"]]),
    );
    expect(view).toEqual({
      id: "1",
      label: "Adjustment",
      eventTitle: null,
      note: "Duplicate check-in",
      points: "−5",
      negative: true,
      date: "3 Dec 2026",
      manual: true,
      by: "Kia R",
    });
  });

  it("shows an earned check-in with its event", () => {
    const view = ledgerEntryView({
      id: "2",
      action_key: "event_attendance",
      points: 10,
      created_at: "2026-11-20T09:00:00Z",
      events: [{ title: "Sunday Long Run" }],
    });
    expect(view).toMatchObject({
      label: "Event check-in",
      eventTitle: "Sunday Long Run",
      points: "+10",
      negative: false,
      manual: false,
      by: null,
      note: null,
    });
  });

  it("marks admin check-ins as manual, with an unknown admin as null", () => {
    const view = ledgerEntryView({
      id: "3",
      action_key: "event_attendance",
      points: 10,
      created_by: "gone",
      created_at: "2026-11-20T09:00:00Z",
    });
    expect(view.manual).toBe(true);
    expect(view.by).toBeNull();
  });
});
