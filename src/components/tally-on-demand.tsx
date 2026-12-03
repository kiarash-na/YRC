"use client";

import { useEffect } from "react";

import { TALLY_FORM_ID, TALLY_FORM_URL } from "@/lib/tally";

declare global {
  interface Window {
    /** Set by Tally's embed.js once it has loaded. */
    Tally?: { openPopup(formId: string, options?: object): void };
  }
}

const EMBED_SRC = "https://tally.so/widgets/embed.js";
/** The Join triggers: data-tally-* buttons and tally-open hash links (src/lib/tally.ts). */
const TRIGGER = '[data-tally-open], a[href*="#tally-open="]';

let loading: Promise<void> | null = null;

function loadEmbed(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = EMBED_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Tally embed failed to load"));
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Loads Tally's embed script on the first click on a "Join YRC" trigger
 * instead of on every page, so no visitor contacts tally.so before opening
 * the form (/terms#cookies). The first click is held back, the script is
 * loaded once, and the same trigger is clicked again: Tally's own delegated
 * listener then opens the popup with exactly the trigger's options and
 * hidden fields. After that, this component steps aside. If the script
 * can't load, the visitor goes to the form page on tally.so instead.
 * Renders nothing; mounted once in the marketing layout.
 */
export function TallyOnDemand() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (window.Tally) return; // Loaded: Tally's own listener handles it.
      const trigger = event.target instanceof Element ? event.target.closest(TRIGGER) : null;
      if (!(trigger instanceof HTMLElement)) return;
      event.preventDefault();
      if (loading) return; // Already loading: this click opens nothing extra.
      loadEmbed().then(
        () => {
          if (!window.Tally) window.location.assign(TALLY_FORM_URL);
          else if (trigger.isConnected) trigger.click();
          else window.Tally.openPopup(TALLY_FORM_ID, { layout: "modal", width: 500, overlay: true });
        },
        () => {
          loading = null;
          window.location.assign(TALLY_FORM_URL);
        },
      );
    };
    // Capture phase: runs before React's handlers (e.g. next/link), which
    // then see the click as handled.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
