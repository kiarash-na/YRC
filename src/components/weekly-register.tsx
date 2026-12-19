"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useId, useState } from "react";

import { RegisterPanel, useEventRegistrations } from "@/components/event-register";
import { formatShortDate, formatWeekday, weekOfMonth, type SeriesDate } from "@/lib/content-shared";
import { weekStatusLabel, type Availability } from "@/lib/registration-state";

interface WeeklyRegisterProps {
  /** The series' open dates, soonest first. */
  dates: SeriesDate[];
  /** The date whose page this is — selected first. */
  currentId: string;
  title: string;
  /** Server-rendered capacity + counts per date (no layout shift); refreshed on mount. */
  availability?: Record<string, Availability>;
  /** The weeks link a Strava club event (offer/run the member's Strava join sync). */
  stravaJoinable?: boolean;
}

/**
 * Register for a weekly run: a dropdown of the open weeks (this page's date
 * first, selected), then the usual Register box acts on the chosen date.
 * Each date is its own event row, so registration, the waitlist,
 * unregistering, the login round-trip and QR check-in all work per date.
 * The member's own state and every week's availability load in one batch;
 * each week is marked "✓ booked", "waitlist #n" or "full" next to its date.
 * Members can book as many weeks as they like.
 */
export function WeeklyRegister({ dates, currentId, title, availability, stravaJoinable = false }: WeeklyRegisterProps) {
  const [selectedId, setSelectedId] = useState(
    dates.some((d) => d.id === currentId) ? currentId : dates[0]?.id,
  );
  const selectId = useId();
  const current = dates.find((d) => d.id === currentId) ?? null;
  // ?register=1 acts on the date that opens selected (this page's date).
  const registrations = useEventRegistrations(dates, availability ?? {}, current ?? dates[0] ?? null, {
    stravaJoinable,
  });
  const selected = dates.find((d) => d.id === selectedId) ?? dates[0];
  const weekday = formatWeekday(dates[0]?.date ?? "");

  if (!selected) return null;

  const { mine } = registrations;
  const booked = dates.filter((d) => mine[d.id]?.status === "confirmed").length;
  const selectedState = mine[selected.id]?.status;

  // The page's own date first (the default), then the other open weeks.
  const options = current ? [current, ...dates.filter((d) => d.id !== current.id)] : dates;
  const optionLabel = (date: SeriesDate) => {
    const { month, week } = weekOfMonth(date.date);
    const status = weekStatusLabel(mine[date.id], registrations.availability[date.id]);
    return `${formatShortDate(date.date)} · ${month} week ${week}${status ? ` · ${status}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={selectId} className="text-caption font-bold tracking-[0.2em] uppercase">
            Pick your {weekday}
          </label>
          {booked > 0 && (
            <span className="text-caption font-semibold text-green-700 dark:text-green-500">
              {booked} {booked === 1 ? "week" : "weeks"} booked
            </span>
          )}
        </div>
        <div className="relative">
          <CalendarDays
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <select
            id={selectId}
            value={selected.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-12 w-full cursor-pointer appearance-none rounded-lg border border-border bg-background pr-10 pl-10 text-body-small font-semibold text-foreground transition-colors hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {options.map((date) => (
              <option key={date.id} value={date.id}>
                {optionLabel(date)}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
        </div>
        <p className="text-caption text-muted-foreground">
          {selectedState === "confirmed"
            ? "You're booked for this week. Pick another week to add it too."
            : selectedState === "waitlisted"
              ? "You're on this week's waitlist. Pick another week to book it too."
              : `Open for the next ${dates.length} weeks. Book as many as you like.`}
        </p>
      </div>

      <RegisterPanel
        key={selected.id}
        event={selected}
        title={`${title} on ${formatShortDate(selected.date)}`}
        registrations={registrations}
      />
    </div>
  );
}
