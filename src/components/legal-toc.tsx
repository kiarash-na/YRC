"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** A TOC click's smooth jump (see LegalToc); the link's own fragment navigation still runs. */
function smoothJump(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
  if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
  // A modified click opens a new tab or window: this page doesn't move.
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const root = document.documentElement;
  root.style.scrollBehavior = "smooth";
  // The fragment scroll starts during this click's default action; once it
  // is under way the rule can go. Chromium drops a fragment scroll that
  // starts while an earlier smooth jump is still running (the URL changes,
  // the page stays put), so aim at the section explicitly as well: same
  // target, so it's seamless when the fragment scroll did run.
  window.setTimeout(() => {
    root.style.removeProperty("scroll-behavior");
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 0);
}

interface LegalTocProps {
  sections: readonly { id: string; title: string; label: string }[];
  className?: string;
}

/**
 * "On this page" for /terms: plain #anchor links (they work without JS,
 * keep the browser's own focus and history handling, and are reachable by
 * keyboard like any link). Two enhancements once hydrated:
 *
 *  - smooth scrolling for a click, only when the visitor allows motion: the
 *    root gets `scroll-behavior: smooth` just for this one jump (a global
 *    rule would also animate Next's scroll-to-top on navigation);
 *  - the section being read is marked (aria-current="location").
 */
export function LegalToc({ sections, className }: LegalTocProps) {
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const visible = new Set<string>();
    // A section counts as "being read" while it crosses the top 40% of
    // the viewport; with two there, the later one wins.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const reading = sections.findLast((section) => visible.has(section.id));
        setCurrent(reading?.id ?? null);
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const section of sections) {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav
      aria-labelledby="legal-toc-heading"
      className={cn("rounded-xl border border-border p-5 lg:border-0 lg:p-0", className)}
    >
      <p
        id="legal-toc-heading"
        className="text-caption font-bold tracking-[0.3em] text-muted-foreground uppercase"
      >
        On this page
      </p>
      <ol className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:mt-4 lg:grid-cols-1">
        {sections.map((section, i) => {
          const isCurrent = current === section.id;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                onClick={(event) => smoothJump(event, section.id)}
                aria-current={isCurrent ? "location" : undefined}
                className={cn(
                  "flex items-baseline gap-2 rounded-r-sm border-l-2 py-1.5 pr-2 pl-3 transition-colors lg:py-2",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  isCurrent
                    ? "border-yrc-accent text-foreground"
                    : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                )}
              >
                <span className="w-5 shrink-0 text-caption tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="flex flex-col">
                  <span className="text-body-small font-medium">{section.title}</span>
                  {/* German name: desktop only, keeps the phone list compact. */}
                  <span lang="de" className="hidden text-caption text-muted-foreground lg:block">
                    {section.label}
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
