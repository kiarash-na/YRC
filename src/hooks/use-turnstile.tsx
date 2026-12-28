"use client";

import { useCallback, useRef } from "react";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let script: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  script ??= new Promise<TurnstileApi>((resolve, reject) => {
    const element = document.createElement("script");
    const failed = () => {
      script = null;
      element.remove();
      reject(new Error("Turnstile could not be loaded"));
    };
    element.src = SCRIPT;
    element.async = true;
    element.onload = () => (window.turnstile ? resolve(window.turnstile) : failed());
    element.onerror = failed;
    document.head.appendChild(element);
  });
  return script;
}

/**
 * Bot check for forms that send a mail or keep an address. Nothing loads until
 * somebody touches the form (`prepare` on focus), and it only shows when
 * Cloudflare needs a click. Place `widget` in the form, await `getToken()` on
 * submit; an empty token means it failed, and the server says so.
 */
export function useTurnstile() {
  const container = useRef<HTMLDivElement>(null);

  const prepare = useCallback(() => {
    void loadTurnstile().catch(() => {});
  }, []);

  const getToken = useCallback(async (): Promise<string> => {
    let remove = () => {};
    try {
      const turnstile = await loadTurnstile();
      const parent = container.current;
      if (!parent) return "";
      const element = document.createElement("div");
      parent.replaceChildren(element);
      return await new Promise<string>((resolve) => {
        const id = turnstile.render(element, {
          sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
          appearance: "interaction-only",
          size: "flexible",
          callback: resolve,
          "error-callback": () => resolve(""),
        });
        remove = () => {
          turnstile.remove(id);
          element.remove();
        };
      });
    } catch {
      return "";
    } finally {
      remove();
    }
  }, []);

  return { widget: <div ref={container} className="empty:hidden" />, prepare, getToken };
}
