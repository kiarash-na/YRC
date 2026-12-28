import { afterEach, describe, expect, it, vi } from "vitest";

import { reloadForMissingFile, WATCH_FILES } from "@/lib/missing-files";

function page({ type = "navigate", online = true } = {}) {
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const reload = vi.fn();
  let later = () => {};
  new Function("addEventListener", "performance", "navigator", "location", "setTimeout", WATCH_FILES)(
    (name: string, run: (event: unknown) => void) => (listeners[name] ??= []).push(run),
    { getEntriesByType: () => [{ type }] },
    { onLine: online },
    { origin: "https://x.test", reload },
    (run: () => void) => (later = run),
  );
  const fire = (name: string, event: unknown = {}) => listeners[name].forEach((run) => run(event));
  return { fire, reload, loaded: () => (fire("load"), later()) };
}
const own = { target: { src: "https://x.test/_next/static/chunks/a.js" } };
const rejected = (message: string) => ({ reason: new TypeError(message) });

afterEach(() => vi.unstubAllGlobals());

describe("a page whose own file is missing", () => {
  it("loads once more, and only once", () => {
    const { fire, reload } = page();
    fire("error", own);
    fire("error", own);
    fire("unhandledrejection", rejected("Failed to fetch dynamically imported module: x"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never loops: a reload isn't followed by another", () => {
    const { fire, reload } = page({ type: "reload" });
    fire("error", own);
    fire("yrc:missing-file");
    expect(reload).not.toHaveBeenCalled();
  });

  it("knows every browser's words, and leaves everything else alone", () => {
    for (const words of ["Failed to fetch dynamically imported module: x", "error loading dynamically imported module: x", "Importing a module script failed."]) {
      const { fire, reload } = page();
      fire("unhandledrejection", rejected(words));
      expect(reload, words).toHaveBeenCalledTimes(1);
    }
    const { fire, reload } = page();
    fire("error", { target: { src: "https://x.test/avatar?u=1" } });
    fire("error", { target: { href: "https://elsewhere.test/_next/static/a.js" } });
    fire("error", { target: {}, message: "a bug" });
    fire("unhandledrejection", { reason: undefined });
    fire("unhandledrejection", rejected("a bug"));
    expect(reload).not.toHaveBeenCalled();
  });

  it("does nothing offline or once somebody uses the page, except from the error page", () => {
    const offline = page({ online: false });
    offline.fire("error", own);
    expect(offline.reload).not.toHaveBeenCalled();
    const used = page();
    used.loaded();
    used.fire("error", own);
    used.fire("unhandledrejection", rejected("Importing a module script failed."));
    expect(used.reload).not.toHaveBeenCalled();
    used.fire("yrc:missing-file");
    expect(used.reload).toHaveBeenCalledTimes(1);
  });

  it("the error page asks only when a file was the reason", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    reloadForMissingFile(new Error("a bug"));
    reloadForMissingFile(null);
    expect(dispatchEvent).not.toHaveBeenCalled();
    reloadForMissingFile(new Error("error loading dynamically imported module"));
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });
});
