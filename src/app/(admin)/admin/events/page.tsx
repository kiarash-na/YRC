import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";

import { AdminEventFill } from "@/components/admin-event-fill";
import { AdminUrlTabs } from "@/components/admin-event-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/lib/admin";
import { EVENT_CATEGORY_LABELS, formatDate, type EventCategory } from "@/lib/content-shared";
import { berlinToday, isEventOver, NO_COUNTS, type EventCounts } from "@/lib/participants";

interface EventRow {
  id: string;
  title: string;
  event_date: string;
  end_date: string | null;
  city: string;
  category: string;
  is_past: boolean;
  recurrence: string | null;
}

export default async function AdminEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string | string[] }>;
}) {
  const { admin } = await requireAdmin();
  const { show } = await searchParams;

  const [{ data: events, error }, { data: counts, error: countsError }] = await Promise.all([
    admin
      .from("events")
      .select("id, title, event_date, end_date, city, category, is_past, recurrence")
      // Newest first, as before: past the API's 1000-row cap the oldest past
      // events drop out, never the upcoming ones.
      .order("event_date", { ascending: false }),
    admin.from("event_participant_counts").select("event_id, capacity, registered, waitlisted, checked_in"),
  ]);
  if (error) console.error("admin events list failed:", error.message);
  if (countsError) console.error("admin event counts failed:", countsError.message);

  const countsByEvent = new Map<string, EventCounts>(
    (counts ?? []).map((c) => [
      c.event_id as string,
      { capacity: c.capacity, registered: c.registered, waitlisted: c.waitlisted, checked_in: c.checked_in },
    ]),
  );

  const today = berlinToday();
  const rows = (events ?? []) as EventRow[];
  // Upcoming: soonest first. Past: newest first.
  const upcoming = rows.filter((e) => !isEventOver(e, today)).reverse();
  const past = rows.filter((e) => isEventOver(e, today));

  const list = (items: EventRow[], empty: string) => (
    <Card>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-2 text-caption text-muted-foreground">
            {error
              ? "Couldn't load the events. Try again in a minute."
              : rows.length === 0
                ? "No events in the database yet — run the seed SQL first."
                : empty}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {items.map((event) => (
              <EventListRow key={event.id} event={event} counts={countsByEvent.get(event.id) ?? NO_COUNTS} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-h2">Events</h1>
        <Button
          className="h-11 gap-1.5 sm:h-8"
          render={<Link href="/admin/events/new" />}
          nativeButton={false}
        >
          <Plus className="size-4" aria-hidden="true" />
          New event
        </Button>
      </div>

      <AdminUrlTabs
        label="Events"
        param="show"
        initial={Array.isArray(show) ? show[0] : show}
        tabs={[
          {
            value: "upcoming",
            label: `Upcoming (${upcoming.length})`,
            content: list(upcoming, "No upcoming events — create one."),
          },
          {
            value: "past",
            label: `Past (${past.length})`,
            content: list(past, "No past events yet."),
          },
        ]}
      />
    </div>
  );
}

function EventListRow({ event, counts }: { event: EventRow; counts: EventCounts }) {
  return (
    <li>
      <Link
        href={`/admin/events/${event.id}`}
        className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
          <div className="min-w-0 sm:flex-1">
            <p className="truncate text-body-small font-medium">{event.title}</p>
            <p className="text-caption text-muted-foreground">
              {formatDate(event.event_date)} · {event.city}
            </p>
          </div>
          <AdminEventFill counts={counts} className="sm:w-64" />
          <div className="flex flex-wrap items-center gap-1.5 sm:w-56 sm:flex-nowrap sm:justify-end">
            {event.recurrence === "weekly" && <Badge variant="outline">Weekly</Badge>}
            {event.is_past && <Badge variant="secondary">Past</Badge>}
            <Badge variant="secondary" className="uppercase">
              {EVENT_CATEGORY_LABELS[event.category as EventCategory] ?? event.category}
            </Badge>
          </div>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}
