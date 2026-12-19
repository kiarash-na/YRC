import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sweep = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/strava-sync", () => ({ runStravaJoinSweep: sweep }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

const route = await import("@/app/api/cron/strava-joins/route");

const CRON = "0123456789abcdef0123456789abcdef";
const VAULT = "v".repeat(48);

const request = (authorization?: string) =>
  new Request("https://yasrise.run/api/cron/strava-joins", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });

describe("POST /api/cron/strava-joins", () => {
  beforeEach(() => {
    sweep.mockReset();
    rpc.mockReset();
    sweep.mockResolvedValue({ checked: 2, deferred: 0, changes: 1, calls: 2, errors: 0 });
    rpc.mockImplementation(async (_fn: string, args: { p_token: string }) => ({
      data: args.p_token === VAULT,
      error: null,
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is dynamic and answers GET too", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect(route.maxDuration).toBeGreaterThan(0);
    expect(route.GET).toBe(route.POST);
  });

  it("refuses a missing, short or wrong token without running", async () => {
    vi.stubEnv("CRON_SECRET", CRON);
    expect((await route.POST(request())).status).toBe(401);
    expect((await route.POST(request("Bearer short"))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect((await route.POST(request(`Bearer ${"w".repeat(48)}`))).status).toBe(401);
    expect(sweep).not.toHaveBeenCalled();
  });

  it("runs with the Vercel cron secret, without asking the database", async () => {
    vi.stubEnv("CRON_SECRET", CRON);
    const res = await route.POST(request(`Bearer ${CRON}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, checked: 2, deferred: 0, changes: 1, calls: 2, errors: 0 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("runs with the database job's vault secret", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await route.POST(request(`Bearer ${VAULT}`));
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("strava_joins_cron_ok", { p_token: VAULT });
    expect(sweep).toHaveBeenCalledOnce();
  });

  it("fails closed when the secret check errors", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "x", message: "down" } });
    expect((await route.POST(request(`Bearer ${VAULT}`))).status).toBe(401);
    expect(sweep).not.toHaveBeenCalled();
  });

  it("answers 500 without details when the sweep fails", async () => {
    sweep.mockRejectedValue(new Error("secret detail"));
    const res = await route.POST(request(`Bearer ${VAULT}`));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret detail");
  });
});
