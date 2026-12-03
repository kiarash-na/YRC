import { describe, expect, it, vi } from "vitest";

import {
  COOKIE_NOTICE_KEY,
  COOKIE_NOTICE_TTL_DAYS,
  createCookieNoticeStore,
  isDismissed,
  serializeDismissal,
  type NoticeStorage,
} from "@/lib/cookie-notice";

const NOW = new Date("2026-12-03T10:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

/** An in-memory Storage. */
function memoryStorage(initial: Record<string, string> = {}): NoticeStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
  };
}

/** A Storage that throws on every call (blocked storage, Safari private mode…). */
const throwingStorage: NoticeStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

describe("cookie notice entry", () => {
  it("serializes a dismissal as a format version and the day, nothing else", () => {
    expect(serializeDismissal(NOW)).toBe('{"v":1,"at":"2026-12-03"}');
    expect(JSON.parse(serializeDismissal(NOW))).toEqual({ v: 1, at: "2026-12-03" });
  });

  it("counts a current entry as dismissed", () => {
    expect(isDismissed(serializeDismissal(NOW), NOW)).toBe(true);
    expect(isDismissed(serializeDismissal(daysAgo(30)), NOW)).toBe(true);
    expect(isDismissed(serializeDismissal(daysAgo(COOKIE_NOTICE_TTL_DAYS)), NOW)).toBe(true);
  });

  it("ignores entries older than 365 days, from the future, or of another format", () => {
    expect(isDismissed(serializeDismissal(daysAgo(COOKIE_NOTICE_TTL_DAYS + 1)), NOW)).toBe(false);
    expect(isDismissed('{"v":1,"at":"2026-12-05"}', NOW)).toBe(false);
    expect(isDismissed('{"v":2,"at":"2026-12-03"}', NOW)).toBe(false);
    expect(isDismissed('{"v":"1","at":"2026-12-03"}', NOW)).toBe(false);
  });

  it("ignores garbage", () => {
    for (const raw of [null, "", "1", "true", "not json", "[]", "{}", '{"v":1}', '{"v":1,"at":"03.12.2026"}', '{"v":1,"at":"2026-02-31"}']) {
      expect(isDismissed(raw, NOW), String(raw)).toBe(false);
    }
  });
});

describe("cookie notice store", () => {
  it("is dismissed on the server (renders nothing there)", () => {
    const store = createCookieNoticeStore(() => memoryStorage(), () => NOW);
    expect(store.getServerSnapshot()).toBe(true);
  });

  it("shows the note until it is dismissed, then remembers the day", () => {
    const storage = memoryStorage();
    const store = createCookieNoticeStore(() => storage, () => NOW);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    expect(store.getSnapshot()).toBe(false);
    store.dismiss();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toBe(true);
    expect(storage.data.get(COOKIE_NOTICE_KEY)).toBe('{"v":1,"at":"2026-12-03"}');
    unsubscribe();

    // A new page load (fresh store) reads it back.
    expect(createCookieNoticeStore(() => storage, () => NOW).getSnapshot()).toBe(true);
  });

  it("drops an expired, garbage or old-format entry and shows the note again", () => {
    for (const raw of [serializeDismissal(daysAgo(400)), "garbage", '{"v":0,"at":"2026-12-01"}']) {
      const storage = memoryStorage({ [COOKIE_NOTICE_KEY]: raw });
      const store = createCookieNoticeStore(() => storage, () => NOW);
      expect(store.getSnapshot(), raw).toBe(false);
      expect(storage.data.has(COOKIE_NOTICE_KEY), raw).toBe(false);
    }
  });

  it("falls back to memory when storage throws", () => {
    const store = createCookieNoticeStore(() => throwingStorage, () => NOW);
    expect(store.getSnapshot()).toBe(false);
    expect(() => store.dismiss()).not.toThrow();
    expect(store.getSnapshot()).toBe(true);
  });

  it("falls back to memory when there is no storage at all", () => {
    const store = createCookieNoticeStore(() => undefined, () => NOW);
    expect(store.getSnapshot()).toBe(false);
    store.dismiss();
    expect(store.getSnapshot()).toBe(true);
  });
});
