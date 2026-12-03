/**
 * Member-facing event registration: capacity, waitlist and what the event
 * page's Register box says. Pure helpers shared by the server action
 * (src/lib/actions/registration.ts), the page loader and the client widgets
 * (src/components/event-register.tsx, weekly-register.tsx).
 *
 * The database is the authority (supabase/migrations/0014): the member RPCs
 * register_for_event / cancel_registration decide confirmed vs waitlist
 * under a row lock; get_event_availability and get_my_registrations only
 * feed the labels, so a slightly stale count can never overbook.
 */

/** Capacity and head counts for one event (get_event_availability). */
export interface Availability {
  /** null = unlimited. */
  capacity: number | null;
  confirmed: number;
  waitlisted: number;
}

/** The signed-in member's own registration (get_my_registrations). */
export type MyRegistration =
  | { status: "confirmed" }
  | { status: "waitlisted"; position: number | null };

/** What the Register box shows for one event. */
export type RegisterState =
  | { kind: "registered" }
  | { kind: "waitlisted"; position: number | null }
  /** spotsLeft/capacity null = unlimited (or counts unknown). */
  | { kind: "open"; spotsLeft: number | null; capacity: number | null }
  | { kind: "full"; waitlisted: number };

/** "Only N spots left" from this many free spots down. */
export const FEW_SPOTS = 3;

/**
 * Free spots a newcomer can take. The waitlist goes first: register_for_event
 * promotes waiting members into any free spot before it seats someone new.
 * null = unlimited capacity or no counts.
 */
export function spotsLeft(availability: Availability | null | undefined): number | null {
  if (!availability || availability.capacity == null) return null;
  return Math.max(0, availability.capacity - availability.confirmed - availability.waitlisted);
}

export function registerState(
  mine: MyRegistration | null | undefined,
  availability: Availability | null | undefined,
): RegisterState {
  if (mine?.status === "confirmed") return { kind: "registered" };
  if (mine?.status === "waitlisted") return { kind: "waitlisted", position: mine.position };
  const left = spotsLeft(availability);
  if (left === 0) return { kind: "full", waitlisted: availability?.waitlisted ?? 0 };
  return { kind: "open", spotsLeft: left, capacity: availability?.capacity ?? null };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The line under the Register button: "8 of 20 spots left", "Only 2 spots
 * left", "Event is full — 3 on the waitlist". null when there is nothing to
 * say (unlimited capacity, or the member already has a spot / waitlist place).
 */
export function availabilityNote(state: RegisterState): string | null {
  if (state.kind === "full") {
    return state.waitlisted > 0
      ? `Event is full — ${state.waitlisted} on the waitlist`
      : "Event is full — be first on the waitlist";
  }
  if (state.kind !== "open" || state.spotsLeft == null || state.capacity == null) return null;
  if (state.spotsLeft <= FEW_SPOTS) return `Only ${plural(state.spotsLeft, "spot", "spots")} left`;
  return `${state.spotsLeft} of ${state.capacity} spots left`;
}

/** Few spots left: the note is set in the accent weight. */
export function isFewSpots(state: RegisterState): boolean {
  return state.kind === "open" && state.spotsLeft != null && state.spotsLeft <= FEW_SPOTS;
}

/** The primary button's label for a member without a spot. */
export function registerCta(state: RegisterState): "Register" | "Join the waitlist" {
  return state.kind === "full" ? "Join the waitlist" : "Register";
}

/** "#3" — or nothing when the position isn't known. */
export function waitlistPlace(position: number | null | undefined): string {
  return position != null && position > 0 ? `#${position}` : "";
}

/**
 * The waitlisted member's line. `canEmail` = the account has a real email
 * (Strava sign-ins only have a placeholder, so they can't be emailed).
 */
export function waitlistMessage(position: number | null | undefined, canEmail: boolean): string {
  const place = waitlistPlace(position);
  const lead = place ? `You're ${place} on the waitlist` : "You're on the waitlist";
  return canEmail
    ? `${lead} — we'll email you if a spot opens.`
    : `${lead} — you'll move up automatically if a spot opens.`;
}

/** Suffix for a week in the weekly-run dropdown ("✓ booked", "waitlist #2", "full"). */
export function weekStatusLabel(
  mine: MyRegistration | null | undefined,
  availability: Availability | null | undefined,
): string | null {
  const state = registerState(mine, availability);
  switch (state.kind) {
    case "registered":
      return "✓ booked";
    case "waitlisted":
      return state.position ? `waitlist #${state.position}` : "waitlist";
    case "full":
      return "full";
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// RPC results → typed values (the RPCs return json / rows; never trust shape)
// ---------------------------------------------------------------------------

const count = (value: unknown): number => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
};

const positionOf = (value: unknown): number | null => {
  const n = count(value);
  return n > 0 ? n : null;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** get_event_availability rows → event id → availability. */
export function toAvailabilityMap(rows: unknown): Record<string, Availability> {
  const map: Record<string, Availability> = {};
  if (!Array.isArray(rows)) return map;
  for (const row of rows) {
    if (!isRecord(row) || typeof row.event_id !== "string") continue;
    const capacity = row.capacity == null ? null : count(row.capacity) || null;
    map[row.event_id] = { capacity, confirmed: count(row.confirmed), waitlisted: count(row.waitlisted) };
  }
  return map;
}

/** get_my_registrations rows → event id → the member's registration. */
export function toMyRegistrationMap(rows: unknown): Record<string, MyRegistration> {
  const map: Record<string, MyRegistration> = {};
  if (!Array.isArray(rows)) return map;
  for (const row of rows) {
    if (!isRecord(row) || typeof row.event_id !== "string") continue;
    map[row.event_id] =
      row.status === "waitlisted"
        ? { status: "waitlisted", position: positionOf(row.waitlist_position) }
        : { status: "confirmed" };
  }
  return map;
}

export type RegisterRpcStatus = "registered" | "waitlisted" | "closed" | "not_authenticated" | "no_profile";

export interface RegisterRpcResult {
  status: RegisterRpcStatus | "error";
  position: number | null;
  /** Waitlisted members the call moved into free spots (they get an email). */
  promoted: number;
}

const REGISTER_STATUSES: readonly string[] = ["registered", "waitlisted", "closed", "not_authenticated", "no_profile"];

/** register_for_event json → typed result (unknown shapes are an error). */
export function parseRegisterRpc(data: unknown): RegisterRpcResult {
  if (!isRecord(data) || typeof data.status !== "string" || !REGISTER_STATUSES.includes(data.status)) {
    return { status: "error", position: null, promoted: 0 };
  }
  return {
    status: data.status as RegisterRpcStatus,
    position: data.status === "waitlisted" ? positionOf(data.position) : null,
    promoted: count(data.promoted),
  };
}

export interface CancelRpcResult {
  status: "unregistered" | "closed" | "not_authenticated" | "error";
  /**
   * Waitlisted members moved up into the freed spot; null when the function
   * doesn't report it (0014's cancel_registration promotes but returns only
   * the status) — callers then run the idempotent promotion email sweep.
   */
  promoted: number | null;
}

const CANCEL_STATUSES: readonly string[] = ["unregistered", "closed", "not_authenticated"];

/** cancel_registration json → typed result. */
export function parseCancelRpc(data: unknown): CancelRpcResult {
  if (!isRecord(data) || typeof data.status !== "string" || !CANCEL_STATUSES.includes(data.status)) {
    return { status: "error", promoted: null };
  }
  return {
    status: data.status as CancelRpcResult["status"],
    promoted: data.promoted == null ? null : count(data.promoted),
  };
}

/** After a cancel: should the promotion emails go out? */
export function shouldNotifyAfterCancel(result: CancelRpcResult): boolean {
  return result.status === "unregistered" && (result.promoted == null || result.promoted > 0);
}

// ---------------------------------------------------------------------------
// Server action results (src/lib/actions/registration.ts)
// ---------------------------------------------------------------------------

export type RegistrationResult =
  | { status: "registered"; availability: Availability | null }
  | { status: "waitlisted"; position: number | null; availability: Availability | null }
  | { status: "not_authenticated" | "closed" | "no_profile" | "error" };

export type UnregistrationResult =
  | { status: "unregistered"; availability: Availability | null }
  | { status: "not_authenticated" | "closed" | "error" };

/** The error line for a failed register / unregister (null = not an error). */
export function registrationErrorMessage(
  status: RegistrationResult["status"] | UnregistrationResult["status"],
  action: "register" | "unregister",
): string | null {
  switch (status) {
    case "closed":
      return action === "register"
        ? "Registration for this event has closed."
        : "This event has already happened, so the registration can't be changed.";
    case "no_profile":
      return "We couldn't find your member profile. Sign out, sign in again and retry.";
    case "error":
      return action === "register"
        ? "Couldn't register you. Try again in a minute."
        : "Couldn't unregister you. Try again in a minute.";
    default:
      return null;
  }
}

/** The member's registration after a register call (null = none). */
export function mineAfterRegister(result: RegistrationResult): MyRegistration | null {
  if (result.status === "registered") return { status: "confirmed" };
  if (result.status === "waitlisted") return { status: "waitlisted", position: result.position };
  return null;
}
