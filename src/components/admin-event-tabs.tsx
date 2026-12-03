"use client";

import { useState, type ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export interface UrlTab {
  value: string;
  label: ReactNode;
  content: ReactNode;
}

/**
 * Tabs whose selection lives in the URL (`?<param>=<value>`), so links,
 * refresh and server-action re-renders keep the open tab. The server page
 * reads the param and passes it as `initial`; switching tabs only replaces
 * the URL (no server round trip, no history entry). The first tab is the
 * default and keeps the URL clean. Panels stay mounted, so a half-filled
 * form survives a tab switch.
 */
export function AdminUrlTabs({
  tabs,
  initial,
  param = "tab",
  label,
  className,
}: {
  tabs: UrlTab[];
  initial?: string;
  param?: string;
  /** Accessible name of the tab list. */
  label: string;
  className?: string;
}) {
  const fallback = tabs[0]?.value;
  const [value, setValue] = useState(() =>
    tabs.some((t) => t.value === initial) ? (initial as string) : fallback,
  );

  function onValueChange(next: unknown) {
    if (typeof next !== "string") return;
    setValue(next);
    const url = new URL(window.location.href);
    if (next === fallback) url.searchParams.delete(param);
    else url.searchParams.set(param, next);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  return (
    <Tabs value={value} onValueChange={onValueChange} className={cn("gap-4", className)}>
      <TabsList
        aria-label={label}
        className="w-full group-data-horizontal/tabs:h-11 sm:w-fit sm:group-data-horizontal/tabs:h-9"
      >
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value} className="px-3">
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value} keepMounted className="data-hidden:hidden">
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
