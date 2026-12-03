import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const run = vi.hoisted(() => vi.fn());
vi.mock("@/lib/event-emails", () => ({ runEventEmailCron: run }));

const { cronAuthorized } = await import("@/app/api/cron/cron-auth");
const route = await import("@/app/api/cron/event-reminders/route");

const SECRET = "0123456789abcdef0123456789abcdef";

const request = (authorization?: string) =>
  new Request("https://yasrise.run/api/cron/event-reminders", {
    headers: authorization ? { authorization } : {},
  });

describe("cronAuthorized", () => {
  it("fails closed without a (long enough) secret", () => {
    expect(cronAuthorized(`Bearer ${SECRET}`, undefined)).toBe(false);
    expect(cronAuthorized("Bearer ", "")).toBe(false);
    expect(cronAuthorized("Bearer short", "short")).toBe(false);
  });

  it("needs the exact bearer header", () => {
    expect(cronAuthorized(null, SECRET)).toBe(false);
    expect(cronAuthorized("", SECRET)).toBe(false);
    expect(cronAuthorized(SECRET, SECRET)).toBe(false);
    expect(cronAuthorized(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(cronAuthorized(`bearer ${SECRET}`, SECRET)).toBe(false);
    expect(cronAuthorized(`Bearer ${SECRET.slice(0, -1)}é`, SECRET)).toBe(false);
    expect(cronAuthorized(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });
});

describe("GET /api/cron/event-reminders", () => {
  beforeEach(() => {
    run.mockReset();
    run.mockResolvedValue({ date: "2026-12-03", promoted: 0, promotionEmails: 0, errors: [] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is dynamic", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect(route.maxDuration).toBeGreaterThan(0);
  });

  it("answers 401 when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await route.GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("answers 401 for a missing or wrong secret", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await route.GET(request())).status).toBe(401);
    expect((await route.GET(request("Bearer nope"))).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("runs the job with the right secret and returns its summary", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const res = await route.GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, date: "2026-12-03", promoted: 0, promotionEmails: 0, errors: [] });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("answers 500 without details when the job throws", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    run.mockRejectedValue(new Error("db password is hunter2"));
    const res = await route.GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("hunter2");
  });
});
