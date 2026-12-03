/**
 * The cookie notice's "Got it" memory (see /terms#cookies). Informational
 * only: there is nothing to consent to, so the only thing stored is that the
 * visitor closed the note — a format version and the day, in localStorage
 * (never a cookie, never sent to the server). Read through a tiny external
 * store for useSyncExternalStore; pure helpers are exported for tests.
 */

export const COOKIE_NOTICE_KEY = "yrc-cookie-notice";
/** Bump to show the note again after a material change of its wording. */
export const COOKIE_NOTICE_FORMAT = 1;
/** After this many days the entry is ignored and deleted. */
export const COOKIE_NOTICE_TTL_DAYS = 365;

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD (UTC) of a date. */
function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The stored value for a dismissal on `now`: `{"v":1,"at":"YYYY-MM-DD"}`. */
export function serializeDismissal(now: Date): string {
  return JSON.stringify({ v: COOKIE_NOTICE_FORMAT, at: utcDay(now) });
}

/**
 * True only for a well-formed entry of the current format whose day is not
 * in the future and at most COOKIE_NOTICE_TTL_DAYS old.
 */
export function isDismissed(raw: string | null, now: Date): boolean {
  if (!raw) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const { v, at } = parsed as { v?: unknown; at?: unknown };
  if (v !== COOKIE_NOTICE_FORMAT || typeof at !== "string" || !ISO_DAY.test(at)) return false;
  const day = new Date(`${at}T00:00:00Z`);
  // Rejects impossible dates like 2026-02-31 (they don't round-trip).
  if (Number.isNaN(day.getTime()) || utcDay(day) !== at) return false;
  const age = Date.parse(`${utcDay(now)}T00:00:00Z`) - day.getTime();
  return age >= 0 && age <= COOKIE_NOTICE_TTL_DAYS * DAY_MS;
}

/** The slice of Storage the store needs (localStorage in the browser). */
export type NoticeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface CookieNoticeStore {
  subscribe: (listener: () => void) => () => void;
  /** True when the note is dismissed (or unknown, on the server). */
  getSnapshot: () => boolean;
  getServerSnapshot: () => boolean;
  dismiss: () => void;
}

/**
 * A store over `storage()` (which may throw, e.g. when storage is blocked).
 * If storage can't be read or written, an in-memory flag keeps the note
 * hidden for the rest of the tab session once it was dismissed.
 */
export function createCookieNoticeStore(
  storage: () => NoticeStorage | undefined,
  now: () => Date = () => new Date(),
): CookieNoticeStore {
  const listeners = new Set<() => void>();
  let dismissedInMemory = false;

  const notify = () => {
    for (const listener of listeners) listener();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      // Closing the note in another tab hides it here too.
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === COOKIE_NOTICE_KEY) listener();
      };
      if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
    getSnapshot() {
      if (dismissedInMemory) return true;
      try {
        const store = storage();
        if (!store) return false;
        const raw = store.getItem(COOKIE_NOTICE_KEY);
        if (raw === null) return false;
        if (isDismissed(raw, now())) return true;
        // Expired, garbage or an old format: forget it.
        store.removeItem(COOKIE_NOTICE_KEY);
        return false;
      } catch {
        return false;
      }
    },
    getServerSnapshot: () => true,
    dismiss() {
      dismissedInMemory = true;
      try {
        storage()?.setItem(COOKIE_NOTICE_KEY, serializeDismissal(now()));
      } catch {
        // Blocked storage: the in-memory flag still hides it in this tab.
      }
      notify();
    },
  };
}

/** The app's store, over window.localStorage. */
export const cookieNoticeStore = createCookieNoticeStore(() =>
  typeof window === "undefined" ? undefined : window.localStorage,
);
