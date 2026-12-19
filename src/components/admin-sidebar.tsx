"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import {
  CalendarDays,
  Globe,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Images,
  Inbox,
  NotebookPen,
  Palette,
  SwatchBook,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";

const NAV_ITEMS: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** Accent tab (yellow, bold) that stands out from the rest. */
  highlight?: boolean;
}[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/agent", label: "Agent", icon: Sparkles, highlight: true },
  { href: "/admin/mail", label: "Mail", icon: Inbox },
  { href: "/admin/events", label: "Events", icon: CalendarDays },
  { href: "/admin/journal", label: "Journal", icon: NotebookPen },
  { href: "/admin/studio", label: "Studio", icon: Palette },
  { href: "/admin/brand", label: "Brand", icon: SwatchBook },
  { href: "/admin/media", label: "Media", icon: Images },
  { href: "/admin/scoring", label: "Scoring", icon: Star },
  { href: "/admin/members", label: "Members", icon: Users },
  { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
  { href: "/admin/admins", label: "Admins", icon: ShieldCheck },
];

function isActive(href: string, pathname: string) {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

export function AdminNav({
  orientation = "vertical",
  onNavigate,
}: {
  orientation?: "vertical" | "horizontal";
  /** Called when a link is chosen (the mobile menu closes itself). */
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav
      className={cn(
        "flex gap-1",
        orientation === "vertical" ? "flex-col" : "flex-row overflow-x-auto",
      )}
    >
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-body-small font-medium whitespace-nowrap transition-colors md:min-h-0",
              item.highlight
                ? cn(
                    "bg-yrc-accent font-bold text-yrc-accent-foreground hover:bg-yrc-accent/85",
                    active && "ring-2 ring-primary ring-inset",
                  )
                : active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <item.icon className="size-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminSidebarFooter() {
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3">
      <Link
        href="/"
        className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-body-small font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-0"
      >
        <Globe className="size-4" />
        Back to site
      </Link>
      <a
        href="/auth/logout"
        className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-body-small font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-0"
      >
        <LogOut className="size-4" />
        Log out
      </a>
    </div>
  );
}

/**
 * Phone/tablet admin header (below md): sticky bar with the current section
 * and a Menu button that opens every section plus "Back to site" / "Log out"
 * — nothing hidden behind a sideways scroll. Closes on navigation and Escape.
 */
export function AdminMobileBar() {
  const pathname = usePathname();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const current = NAV_ITEMS.find((item) => isActive(item.href, pathname));

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background md:hidden">
      <div className="flex h-14 items-center gap-3 px-4">
        <Link href="/admin" className="shrink-0 text-body-small font-bold tracking-tight">
          YRC <span className="font-medium text-muted-foreground">admin</span>
        </Link>
        {current && (
          <span className="flex min-w-0 items-center gap-1.5 text-body-small text-muted-foreground">
            <span aria-hidden="true">/</span>
            <span className="truncate font-medium text-foreground">{current.label}</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className="ml-auto flex h-11 shrink-0 items-center gap-2 rounded-lg border border-border px-3 text-body-small font-medium transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {open ? <X className="size-4" aria-hidden="true" /> : <Menu className="size-4" aria-hidden="true" />}
          {open ? "Close" : "Menu"}
        </button>
      </div>
      {open && (
        <div
          id={panelId}
          className="flex max-h-[calc(100svh-3.5rem)] flex-col gap-3 overflow-y-auto border-t border-border px-4 pt-3 pb-4"
        >
          <AdminNav onNavigate={() => setOpen(false)} />
          <AdminSidebarFooter />
        </div>
      )}
    </header>
  );
}
