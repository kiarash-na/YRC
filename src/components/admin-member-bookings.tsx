import { ArrowUpRight, CalendarPlus, CheckCircle2, Clock, UserX, X } from "lucide-react";
import Link from "next/link";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { AdminMemberConfirmButton } from "@/components/admin-member-confirm-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { registerMemberForEvent, removeMemberBooking } from "@/lib/actions/members-admin";
import { bookingStatusLabel, canRemoveBooking, formatEventDay, type Booking } from "@/lib/members";
import { formatBerlinDateTime } from "@/lib/participants";

export interface RegisterableEvent {
  id: string;
  title: string;
  event_date: string;
  /** No confirmed spot left: a new booking goes on the waitlist. */
  full: boolean;
}

const selectClass =
  "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-body-small outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9";

/**
 * Member page: the member's bookings (upcoming with Remove, past with how it
 * went) and a form to register them for an upcoming event. Server component;
 * the page loads the rows.
 */
export function AdminMemberBookings({
  profileId,
  memberName,
  upcoming,
  past,
  events,
}: {
  profileId: string;
  memberName: string;
  upcoming: Booking[];
  past: Booking[];
  /** Upcoming events the member isn't booked on yet. */
  events: RegisterableEvent[];
}) {
  const all = [...upcoming, ...past];
  const registrations = all.filter((b) => b.registeredAt).length;
  const checkIns = all.filter((b) => b.checkedInAt).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body font-semibold">
          Bookings · Registrations ({registrations}) · Check-ins ({checkIns})
        </CardTitle>
        <CardDescription>
          {upcoming.length} upcoming · {past.length} past. The event name opens its participants; the
          arrow opens the public event page.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <BookingList
          title="Upcoming"
          empty="No upcoming bookings."
          bookings={upcoming}
          renderAction={(booking) =>
            canRemoveBooking(booking) ? (
              <AdminMemberConfirmButton
                action={removeMemberBooking.bind(null, profileId, booking.event.id)}
                label="Remove"
                aria-label={`Remove ${memberName} from ${booking.event.title}`}
                icon={<X aria-hidden="true" />}
                title="Remove this booking?"
                description={
                  <>
                    <strong>{memberName}</strong> loses their{" "}
                    {booking.status === "waitlisted" ? "place on the waitlist" : "spot"} at{" "}
                    <strong>{booking.event.title}</strong> ({formatEventDay(booking.event.event_date)}).
                    {booking.status === "confirmed" && " The first person on the waitlist, if any, moves up."}
                  </>
                }
                confirmLabel="Remove booking"
                cancelLabel="Keep it"
                destructive
              />
            ) : null
          }
        />

        <BookingList
          title="Past"
          empty="No past events."
          bookings={past}
        />

        <div className="flex flex-col gap-3 border-t border-border pt-5">
          <div>
            <h3 className="text-body-small font-medium">Register for an event</h3>
            <p className="text-caption text-muted-foreground">
              Full events put them on the waitlist, unless you confirm a spot anyway.
            </p>
          </div>
          {events.length === 0 ? (
            <p className="text-caption text-muted-foreground">
              No upcoming events left to book — they&apos;re on all of them, or none are scheduled.
            </p>
          ) : (
            <ActionForm
              action={registerMemberForEvent.bind(null, profileId)}
              resetOnSuccess
              className="flex flex-col gap-3"
            >
              <div className="flex flex-col gap-1.5">
                <label htmlFor="member-register-event" className="text-caption font-medium">
                  Event
                </label>
                <select id="member-register-event" name="event_id" required defaultValue="" className={selectClass}>
                  <option value="" disabled>
                    Choose an upcoming event…
                  </option>
                  {events.map((event) => (
                    <option key={event.id} value={event.id}>
                      {formatEventDay(event.event_date)} · {event.title}
                      {event.full ? " · full (waitlist)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex min-h-11 items-center gap-2 text-body-small sm:min-h-0">
                  <input type="checkbox" name="confirm" className="size-4 accent-foreground" />
                  Confirm even if full
                </label>
                <SubmitButton size="sm" className="h-11 gap-1.5 sm:h-8" icon={<CalendarPlus aria-hidden="true" />}>
                  Register
                </SubmitButton>
              </div>
            </ActionForm>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function BookingList({
  title,
  empty,
  bookings,
  renderAction,
}: {
  title: string;
  empty: string;
  bookings: Booking[];
  renderAction?: (booking: Booking) => React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" aria-label={`${title} bookings`}>
      <h3 className="text-caption font-semibold tracking-wider text-muted-foreground uppercase">{title}</h3>
      {bookings.length === 0 ? (
        <p className="text-caption text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {bookings.map((booking) => {
            const action = renderAction?.(booking);
            return (
              <li
                key={booking.event.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Link
                    href={`/admin/events/${booking.event.id}`}
                    className="truncate text-body-small font-medium underline-offset-4 hover:underline"
                  >
                    {booking.event.title}
                  </Link>
                  <p className="text-caption text-muted-foreground">
                    {[
                      formatEventDay(booking.event.event_date),
                      booking.registeredAt &&
                        `booked ${formatBerlinDateTime(booking.registeredAt)}${booking.addedByAdmin ? " by an admin" : booking.viaStrava ? " via Strava" : ""}`,
                      booking.checkedInAt &&
                        `checked in ${formatBerlinDateTime(booking.checkedInAt)}${booking.checkedInByAdmin ? " by an admin" : ""}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <BookingBadge booking={booking} />
                  <Link
                    href={`/events/${booking.event.slug}`}
                    aria-label={`Public page of ${booking.event.title}`}
                    title="Public event page"
                    className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:size-8"
                  >
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </Link>
                  {action}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function BookingBadge({ booking }: { booking: Booking }) {
  const label = bookingStatusLabel(booking);
  switch (booking.status) {
    case "checked_in":
    case "walk_in":
      return (
        <Badge className="gap-1">
          <CheckCircle2 aria-hidden="true" />
          {label}
        </Badge>
      );
    case "no_show":
      return (
        <Badge variant="destructive" className="gap-1">
          <UserX aria-hidden="true" />
          {label}
        </Badge>
      );
    case "waitlisted":
    case "missed":
      return (
        <Badge variant="secondary" className="gap-1">
          <Clock aria-hidden="true" />
          {label}
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="gap-1">
          <CheckCircle2 aria-hidden="true" />
          {label}
        </Badge>
      );
  }
}
