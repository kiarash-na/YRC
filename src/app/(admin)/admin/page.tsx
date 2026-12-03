import { CalendarDays, ChevronRight, Hourglass, QrCode, Star, Ticket, Users } from "lucide-react";
import Link from "next/link";

import { AdminEventFill } from "@/components/admin-event-fill";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/admin";
import { formatDate, formatShortDate } from "@/lib/content-shared";
import { addDays, berlinToday, isEventOver, NO_COUNTS, type EventCounts } from "@/lib/participants";

/** How far ahead "Sign-ups" looks: today and the next 6 days. */
const SIGNUP_WINDOW_DAYS = 7;

export default async function AdminOverviewPage() {
  const { admin } = await requireAdmin();
  const today = berlinToday();

  const [
    { count: memberCount },
    { count: checkinCount },
    { data: pointsRow },
    { data: upcomingRows, error: upcomingError },
    { data: countRows, error: countsError },
    { data: recentCheckins },
  ] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("event_attendance").select("id", { count: "exact", head: true }),
    admin.from("community_score_total").select("total_points").single(),
    // Not flagged past; the Berlin-day check below drops any the lifecycle job hasn't flipped yet.
    admin
      .from("events")
      .select("id, title, event_date, end_date, is_past, city")
      .eq("is_past", false)
      .order("event_date", { ascending: true }),
    admin.from("event_participant_counts").select("event_id, capacity, registered, waitlisted, checked_in"),
    admin
      .from("event_attendance")
      .select("checked_in_at, profiles(first_name, last_name), events(title)")
      .order("checked_in_at", { ascending: false })
      .limit(10),
  ]);
  if (upcomingError) console.error("overview upcoming events failed:", upcomingError.message);
  if (countsError) console.error("overview event counts failed:", countsError.message);

  const countsByEvent = new Map<string, EventCounts>(
    (countRows ?? []).map((c) => [
      c.event_id as string,
      { capacity: c.capacity, registered: c.registered, waitlisted: c.waitlisted, checked_in: c.checked_in },
    ]),
  );
  const upcoming = (upcomingRows ?? []).filter((e) => !isEventOver(e, today));
  const windowEnd = addDays(today, SIGNUP_WINDOW_DAYS - 1);
  const soon = upcoming.filter((e) => e.event_date <= windowEnd);
  const signupsSoon = soon.reduce((sum, e) => sum + (countsByEvent.get(e.id)?.registered ?? 0), 0);
  const totalPoints = pointsRow?.total_points ?? 0;

  const waitlisted = upcoming.reduce((sum, e) => sum + (countsByEvent.get(e.id)?.waitlisted ?? 0), 0);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  const stats = [
    { label: "Members", value: memberCount ?? 0, icon: Users },
    { label: "Upcoming events", value: upcoming.length, icon: CalendarDays },
    {
      label: "Sign-ups, 7 days",
      value: signupsSoon,
      icon: Ticket,
      note: `Confirmed spots, ${plural(soon.length, "event")}`,
    },
    { label: "Waitlist", value: waitlisted, icon: Hourglass, note: "Across upcoming events" },
    { label: "Check-ins", value: checkinCount ?? 0, icon: QrCode },
    { label: "Points awarded", value: totalPoints, icon: Star },
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <h1 className="text-h2">Overview</h1>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-caption tracking-[0.15em] text-muted-foreground uppercase">
                  {stat.label}
                </p>
                <stat.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="text-h2 font-bold tabular-nums">{stat.value}</p>
              {stat.note && <p className="text-caption text-muted-foreground">{stat.note}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-body font-semibold">Next events</CardTitle>
          <Link
            href="/admin/events"
            className="flex min-h-11 items-center text-caption text-muted-foreground hover:text-foreground sm:min-h-0"
          >
            All events
          </Link>
        </CardHeader>
        <CardContent>
          {upcoming.length === 0 ? (
            <p className="text-caption text-muted-foreground">
              {upcomingError ? "Couldn't load the events. Try again in a minute." : "No upcoming events — create one."}
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {upcoming.slice(0, 5).map((event) => (
                <li key={event.id}>
                  <Link
                    href={`/admin/events/${event.id}`}
                    className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
                      <div className="min-w-0 sm:flex-1">
                        <p className="truncate text-body-small font-medium">{event.title}</p>
                        <p className="text-caption text-muted-foreground">
                          {event.event_date === today ? "Today" : formatShortDate(event.event_date)}
                          {event.city ? ` · ${event.city}` : ""}
                        </p>
                      </div>
                      <AdminEventFill counts={countsByEvent.get(event.id) ?? NO_COUNTS} className="sm:w-64" />
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-body font-semibold">Recent check-ins</CardTitle>
        </CardHeader>
        <CardContent>
          {!recentCheckins || recentCheckins.length === 0 ? (
            <p className="text-caption text-muted-foreground">
              No check-ins yet — share an event QR code to get started.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {recentCheckins.map((row) => {
                const member = row.profiles as unknown as { first_name: string; last_name: string } | null;
                const event = row.events as unknown as { title: string } | null;
                return (
                  <li key={row.checked_in_at} className="flex items-center justify-between gap-3 py-3">
                    <p className="text-body-small">
                      <span className="font-medium">
                        {member ? `${member.first_name} ${member.last_name}`.trim() : "Member"}
                      </span>{" "}
                      <span className="text-muted-foreground">checked in at</span>{" "}
                      <span className="font-medium">{event?.title ?? "an event"}</span>
                    </p>
                    <p className="text-caption shrink-0 text-muted-foreground">
                      {formatDate(row.checked_in_at.slice(0, 10))}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
