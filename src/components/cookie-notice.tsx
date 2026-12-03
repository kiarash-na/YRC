"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { legalHref } from "@/components/legal-sections";
import { Button } from "@/components/ui/button";
import { cookieNoticeStore } from "@/lib/cookie-notice";
import { cn } from "@/lib/utils";

/** Already shown once in this tab: later mounts appear at once, without animation. */
let revealedInTab = false;

/** Tailwind's `lg` breakpoint. */
const LG = "(min-width: 64rem)";
/**
 * Sticky asides the note must not cover at lg+ (the event page's Register
 * CTA): the note then sits just right of them, still on the left half.
 */
const AVOID = "[data-cookie-notice-avoid]";
const AVOID_GAP = 24;

const LINK =
  "text-foreground underline underline-offset-4 py-2 sm:py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";

/**
 * The small cookie note (informational only, nothing to consent to; see
 * /terms#cookies and src/lib/cookie-notice.ts). Bottom-left, compact,
 * opaque and non-modal: no overlay, no focus steal, nothing blocked. It
 * appears on the first scroll (or at once on a page that can't scroll), is
 * never shown on /terms, and "Got it" hides it for 12 months. While it is
 * visible, an in-flow spacer after the footer and a matching
 * scroll-padding-bottom keep the page end and focused elements clear of it.
 * Rendered only on the client (the server snapshot is "dismissed"), so
 * returning visitors never see a flash.
 */
export function CookieNotice() {
  const dismissed = useSyncExternalStore(
    cookieNoticeStore.subscribe,
    cookieNoticeStore.getSnapshot,
    cookieNoticeStore.getServerSnapshot,
  );
  const pathname = usePathname();
  const hidden = dismissed || pathname === "/terms";
  const [revealed, setRevealed] = useState(revealedInTab);
  const [animate, setAnimate] = useState(!revealedInTab);
  const cardRef = useRef<HTMLElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  /** Where focus came from when it entered the note (restored on keyboard dismissal). */
  const focusOrigin = useRef<HTMLElement | null>(null);
  const visible = !hidden && revealed;

  // Appear on the first scroll, or straight away if the page can't scroll
  // (or is already scrolled, e.g. a restored position).
  useEffect(() => {
    if (hidden || revealed) return;
    const reveal = () => {
      revealedInTab = true;
      setRevealed(true);
    };
    const frame = requestAnimationFrame(() => {
      const root = document.documentElement;
      if (root.scrollHeight <= window.innerHeight || window.scrollY > 0) reveal();
    });
    window.addEventListener("scroll", reveal, { once: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", reveal);
    };
  }, [hidden, revealed]);

  // Position (clear of sticky asides at lg+), spacer and scroll padding.
  useEffect(() => {
    const card = cardRef.current;
    const spacer = spacerRef.current;
    if (!visible || !card || !spacer) return;
    const root = document.documentElement;
    const lg = window.matchMedia(LG);
    const update = () => {
      const avoid = lg.matches ? document.querySelector(AVOID) : null;
      let left = "";
      if (avoid) {
        const x = Math.round(avoid.getBoundingClientRect().right + AVOID_GAP);
        if (x + card.offsetWidth + AVOID_GAP <= window.innerWidth) left = `${x}px`;
      }
      card.style.left = left;
      const space = Math.ceil(card.offsetHeight + (parseFloat(getComputedStyle(card).bottom) || 0));
      spacer.style.height = `${space}px`;
      root.style.scrollPaddingBottom = `${space}px`;
    };
    let frame = 0;
    const schedule = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };
    update();
    const resizes = new ResizeObserver(schedule);
    resizes.observe(card);
    // A page streamed in after a client navigation may bring an aside.
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      resizes.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", schedule);
      root.style.scrollPaddingBottom = "";
    };
  }, [visible, pathname]);

  if (!visible) return null;

  const rememberFocusOrigin = (event: React.FocusEvent<HTMLElement>) => {
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
      focusOrigin.current = from;
    }
  };

  const dismiss = (event: React.MouseEvent<HTMLButtonElement>) => {
    // Keyboard activation (detail 0) with focus in the note: put focus back
    // where it came from, or on the main content. A tap or click moves no
    // focus (it could pop up a phone keyboard on a field it came from).
    if (event.detail === 0 && cardRef.current?.contains(document.activeElement)) {
      const origin = focusOrigin.current;
      const target = origin?.isConnected ? origin : document.getElementById("main");
      if (target && target === document.getElementById("main") && !target.hasAttribute("tabindex")) {
        target.tabIndex = -1;
        target.style.outline = "none";
      }
      target?.focus({ preventScroll: true });
    }
    cookieNoticeStore.dismiss();
  };

  return (
    <>
      <div ref={spacerRef} aria-hidden="true" className="shrink-0 print:hidden" />
      <section
        ref={cardRef}
        aria-label="Cookie notice"
        onFocus={rememberFocusOrigin}
        onAnimationEnd={() => setAnimate(false)}
        className={cn(
          "fixed bottom-4 left-4 z-20 max-h-[40svh] w-[calc(100%-5rem)] max-w-sm overflow-y-auto rounded-xl border border-foreground/15 bg-background p-4 text-foreground shadow-sm sm:bottom-6 sm:left-6 print:hidden",
          animate &&
            "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-700 motion-safe:ease-(--yrc-ease-out)",
        )}
      >
        <p className="text-body-small">
          <strong className="font-semibold">Cookies — just the essentials.</strong>{" "}
          <span className="sm:hidden">No tracking, no ads.</span>
          <span className="hidden sm:inline">
            No tracking, no analytics, no ads.
            <span className="[@media(max-height:30rem)]:hidden">
              {" "}
              We only store what the site needs, like your sign-in. Photos, videos and
              maps come from providers working for us; the Join form loads only when you
              open it.
            </span>
          </span>
        </p>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 text-body-small font-medium">
            <Link href={legalHref("cookies")} className={LINK}>
              What we store
            </Link>
            <Link href={legalHref("privacy")} className={cn(LINK, "hidden sm:inline-flex")}>
              Privacy
            </Link>
          </div>
          <Button
            type="button"
            aria-label="Got it, hide cookie notice"
            onClick={dismiss}
            className="px-4 max-sm:h-10"
          >
            Got it
          </Button>
        </div>
      </section>
    </>
  );
}
