/**
 * Points ledger (score_entries) helpers — pure, shared by the admin member
 * page, the member's own /profile and the scoring settings.
 */

import { formatBerlinDate } from "@/lib/members";

/**
 * Manual adjustments by an admin (migration 0014). A ledger-only action:
 * priced per entry (admin_adjust_points), never earned, so it has no price
 * on the scoring page and isn't listed as a way to earn points.
 */
export const ADMIN_ADJUSTMENT = "admin_adjustment";

const LEDGER_ONLY_ACTIONS: ReadonlySet<string> = new Set([ADMIN_ADJUSTMENT]);

export function isLedgerOnlyAction(key: string): boolean {
  return LEDGER_ONLY_ACTIONS.has(key);
}

const ACTION_LABELS: Record<string, string> = {
  event_attendance: "Event check-in",
  newsletter_subscribe: "Newsletter sign-up",
  strava_connect: "Strava connected",
  profile_complete: "Profile completed",
  [ADMIN_ADJUSTMENT]: "Adjustment",
};

/** "event_attendance" → "Event check-in"; unknown keys → "Challenge completed". */
export function actionLabel(key: string): string {
  if (Object.hasOwn(ACTION_LABELS, key)) return ACTION_LABELS[key];
  const words = key.replaceAll("_", " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Points";
}

/** Signed points with a real minus sign: 10 → "+10", -5 → "−5", 0 → "0". */
export function formatPoints(points: number): string {
  if (points > 0) return `+${points}`;
  if (points < 0) return `−${Math.abs(points)}`;
  return "0";
}

// ---------------------------------------------------------------------------
// Manual adjustments (admin form)
// ---------------------------------------------------------------------------

/** Same bounds as admin_adjust_points() in 0014. */
export const MAX_ADJUSTMENT_POINTS = 10_000;
export const MAX_ADJUSTMENT_NOTE = 300;

export type PointsAdjustment =
  | { ok: true; points: number; note: string }
  | { ok: false; error: string };

/**
 * Validate the "Adjust points" form: `direction` is "add" or "deduct",
 * `amount` a whole number from 1 to 10,000, `note` the reason (required,
 * max 300 characters; the member sees it).
 */
export function parsePointsAdjustment(input: {
  direction: unknown;
  amount: unknown;
  note: unknown;
}): PointsAdjustment {
  const direction = input.direction === "deduct" ? -1 : input.direction === "add" ? 1 : 0;
  if (!direction) return { ok: false, error: "Choose whether to add or deduct points." };

  const amountText = typeof input.amount === "string" ? input.amount.trim() : "";
  const amount = /^\d{1,6}$/.test(amountText) ? Number(amountText) : Number.NaN;
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_ADJUSTMENT_POINTS) {
    return { ok: false, error: `Points must be a whole number from 1 to ${MAX_ADJUSTMENT_POINTS.toLocaleString("en-GB")}.` };
  }

  const note = typeof input.note === "string" ? input.note.trim().replace(/\s+/g, " ") : "";
  if (!note) return { ok: false, error: "Add a reason. The member sees it in their points history." };
  if (note.length > MAX_ADJUSTMENT_NOTE) {
    return { ok: false, error: `Keep the reason under ${MAX_ADJUSTMENT_NOTE} characters.` };
  }

  return { ok: true, points: direction * amount, note };
}

// ---------------------------------------------------------------------------
// Ledger rows
// ---------------------------------------------------------------------------

export interface LedgerEntryInput {
  id: string;
  action_key: string;
  points: number;
  created_at: string;
  /** Reason of a manual adjustment (0014). */
  note?: string | null;
  /** Admin who made the entry: manual adjustment or manual check-in (0014). */
  created_by?: string | null;
  events?: { title: string; slug?: string } | { title: string; slug?: string }[] | null;
}

export interface LedgerEntryView {
  id: string;
  label: string;
  /** Event title (check-ins), when the entry belongs to an event. */
  eventTitle: string | null;
  /** The admin's reason (manual adjustments). */
  note: string | null;
  /** "+10" / "−5". */
  points: string;
  negative: boolean;
  /** Berlin calendar date, "3 Dec 2026". */
  date: string;
  /** Made by an admin rather than earned. */
  manual: boolean;
  /** The admin's name, when known (admin pages pass the names in). */
  by: string | null;
}

/** One ledger row for display. `adminNames` maps auth user id → name. */
export function ledgerEntryView(
  entry: LedgerEntryInput,
  adminNames: ReadonlyMap<string, string> = new Map(),
): LedgerEntryView {
  const event = Array.isArray(entry.events) ? entry.events[0] : entry.events;
  const note = entry.note?.trim() || null;
  return {
    id: entry.id,
    label: actionLabel(entry.action_key),
    eventTitle: event?.title ?? null,
    note,
    points: formatPoints(entry.points),
    negative: entry.points < 0,
    date: formatBerlinDate(entry.created_at),
    manual: Boolean(entry.created_by) || entry.action_key === ADMIN_ADJUSTMENT,
    by: entry.created_by ? (adminNames.get(entry.created_by) ?? null) : null,
  };
}
