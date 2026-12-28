/**
 * What an admin server action reports back to the UI. Run it through
 * <ActionForm> / useRunAction() (src/components/admin-action-form.tsx),
 * which toasts `message` / `error` and follows `redirectTo`.
 *
 * Messages are short and human ("Event saved", "Couldn't save the event.
 * That slug is already taken."). Never pass raw database or library errors
 * through: log those server-side and map them with dbErrorMessage().
 *
 * Navigation: actions don't call redirect(). When the admin should land
 * elsewhere afterwards (created → list, deleted → list, duplicated → the
 * copy), the action returns `redirectTo` and the client navigates
 * (router.push) and toasts. The <Toaster> lives in the admin layout, so the
 * toast stays up across that client-side navigation. A failure can carry
 * `redirectTo` too, when the main change was made and only a side step
 * failed (event created, but its GPX route was rejected).
 */
export type ActionResult =
  | { ok: true; message?: string; redirectTo?: string }
  | { ok: false; error: string; redirectTo?: string };

/** The kinds of database errors admin forms run into. */
export type DbErrorKind = "unique" | "check" | "notNull" | "foreignKey" | "raised" | "invalid";

/** SQLite says what broke in words; a check also names its constraint. */
function kindOf(message: string): DbErrorKind | null {
  if (/UNIQUE constraint failed/.test(message)) return "unique";
  if (/CHECK constraint failed/.test(message)) return "check";
  if (/NOT NULL constraint failed/.test(message)) return "notNull";
  if (/FOREIGN KEY constraint failed/.test(message)) return "foreignKey";
  if (/cannot store \w+ value in \w+ column/.test(message)) return "invalid";
  // RAISE(ABORT, …) in a trigger, e.g. the third admin seat.
  if (/SQLITE_CONSTRAINT/.test(message)) return "raised";
  return null;
}

const DEFAULT_MESSAGES: Record<DbErrorKind, string> = {
  unique: "That already exists.",
  check: "One of the values isn't allowed.",
  notNull: "A required field is empty.",
  foreignKey: "It's linked to other records, so that isn't possible.",
  raised: "The database refused the change.",
  invalid: "One of the values is too long or in the wrong format.",
};

export const GENERIC_ERROR = "Something went wrong. Try again in a minute.";

/**
 * A human sentence for a database error; never the raw message (it names
 * tables, constraints and values). `overrides` word it for the form at hand,
 * keyed by kind or by the name of the violated check (the name wins):
 *
 *   dbErrorMessage(error, { unique: "That slug is already taken." })
 *   dbErrorMessage(error, { events_distance_km_check: "Distance must be more than 0 km." })
 */
export function dbErrorMessage(
  error: unknown,
  overrides: Partial<Record<DbErrorKind, string>> & Record<string, string | undefined> = {},
): string {
  const message = String((error as { message?: unknown } | null | undefined)?.message ?? "");
  const constraint = message.match(/CHECK constraint failed: (\w+)/)?.[1];
  const byConstraint = constraint && Object.hasOwn(overrides, constraint) ? overrides[constraint] : undefined;
  if (byConstraint) return byConstraint;
  const kind = kindOf(message);
  return kind ? (overrides[kind] ?? DEFAULT_MESSAGES[kind]) : GENERIC_ERROR;
}

/** Does a write. Null when it worked, else the sentence for the admin; the error itself is logged. */
export async function failureOf(
  what: string,
  write: () => Promise<unknown>,
  overrides?: Parameters<typeof dbErrorMessage>[1],
): Promise<string | null> {
  try {
    await write();
    return null;
  } catch (error) {
    console.error(`${what} failed:`, error);
    return dbErrorMessage(error, overrides);
  }
}

/** For pages that can show the rest without this part. */
export async function orElse<T>(read: Promise<T>, fallback: T, what: string): Promise<T> {
  try {
    return await read;
  } catch (error) {
    console.error(`${what} failed:`, error);
    return fallback;
  }
}

/**
 * Hidden field <ActionForm> adds to every JavaScript submit. A native no-JS
 * post never carries it, so the server can redirect those itself
 * (finishFormAction in src/lib/actions/form-redirect.ts) — with JS the client
 * follows `redirectTo` and toasts instead.
 */
export const JS_SUBMIT_FIELD = "__yrc_js";
