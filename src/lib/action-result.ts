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

/** The Postgres error classes admin forms run into. */
export type DbErrorKind = "unique" | "check" | "notNull" | "foreignKey" | "raised" | "invalid";

const KIND_BY_CODE: Record<string, DbErrorKind> = {
  "23505": "unique", // unique_violation
  "23514": "check", // check_violation
  "23502": "notNull", // not_null_violation
  "23503": "foreignKey", // foreign_key_violation
  P0001: "raised", // RAISE EXCEPTION in a trigger/function (e.g. max 3 admins)
  "22001": "invalid", // string_data_right_truncation
  "22003": "invalid", // numeric_value_out_of_range
  "22007": "invalid", // invalid_datetime_format
  "22008": "invalid", // datetime_field_overflow
  "22P02": "invalid", // invalid_text_representation
};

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
 * A human sentence for a Supabase/PostgREST error, chosen by its Postgres
 * code; never the raw message (it names tables, constraints and values).
 * `overrides` word it for the form at hand, keyed by kind or by the name of
 * the violated constraint (the constraint name wins):
 *
 *   dbErrorMessage(error, { unique: "That slug is already taken." })
 *   dbErrorMessage(error, { events_distance_km_check: "Distance must be more than 0 km." })
 */
export function dbErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  overrides: Partial<Record<DbErrorKind, string>> & Record<string, string | undefined> = {},
): string {
  const constraint = error?.message?.match(/constraint "([^"]+)"/)?.[1];
  const byConstraint = constraint && Object.hasOwn(overrides, constraint) ? overrides[constraint] : undefined;
  if (byConstraint) return byConstraint;
  const kind = error?.code ? KIND_BY_CODE[error.code] : undefined;
  return kind ? (overrides[kind] ?? DEFAULT_MESSAGES[kind]) : GENERIC_ERROR;
}

/**
 * Hidden field <ActionForm> adds to every JavaScript submit. A native no-JS
 * post never carries it, so the server can redirect those itself
 * (finishFormAction in src/lib/actions/form-redirect.ts) — with JS the client
 * follows `redirectTo` and toasts instead.
 */
export const JS_SUBMIT_FIELD = "__yrc_js";
