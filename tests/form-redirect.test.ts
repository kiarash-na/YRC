import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const redirect = vi.hoisted(() => vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
}));
vi.mock("next/navigation", () => ({ redirect }));

import { JS_SUBMIT_FIELD } from "@/lib/action-result";
import { finishFormAction } from "@/lib/actions/form-redirect";

const form = (js: boolean) => {
  const fd = new FormData();
  fd.set("title", "Run");
  if (js) fd.set(JS_SUBMIT_FIELD, "1");
  return fd;
};

describe("finishFormAction", () => {
  it("redirects a no-JS post to redirectTo (success or partial failure)", () => {
    expect(() => finishFormAction(form(false), { ok: true, message: "Event created", redirectTo: "/admin/events" })).toThrow(
      "NEXT_REDIRECT /admin/events",
    );
    expect(() => finishFormAction(form(false), { ok: false, error: "No QR", redirectTo: "/admin/events/1" })).toThrow(
      "NEXT_REDIRECT /admin/events/1",
    );
  });

  it("returns the result to a JS submit (the client navigates and toasts)", () => {
    const result = { ok: true as const, message: "Event created", redirectTo: "/admin/events" };
    expect(finishFormAction(form(true), result)).toBe(result);
    expect(redirect).not.toHaveBeenCalledWith("/admin/events", expect.anything());
  });

  it("never redirects without a target, off-site, or when called without form data", () => {
    redirect.mockClear();
    expect(finishFormAction(form(false), { ok: true, message: "Saved" })).toEqual({ ok: true, message: "Saved" });
    expect(finishFormAction(form(false), { ok: true, redirectTo: "//evil.example" }).redirectTo).toBe("//evil.example");
    expect(finishFormAction(undefined, { ok: true, redirectTo: "/admin/events" }).redirectTo).toBe("/admin/events");
    expect(redirect).not.toHaveBeenCalled();
  });
});
