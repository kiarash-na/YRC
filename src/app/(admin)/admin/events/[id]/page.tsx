import { ChevronLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { AdminEventForm } from "@/components/admin-event-form";
import { AdminEventMessages } from "@/components/admin-event-messages";
import { AdminEventParticipants } from "@/components/admin-event-participants";
import { AdminUrlTabs } from "@/components/admin-event-tabs";
import { CheckinQr } from "@/components/checkin-qr";
import { SITE_URL } from "@/lib/site";
import { DeleteEventButton } from "@/components/delete-event-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createCheckinToken, duplicateEvent, setCheckinTokenActive, updateEvent } from "@/lib/actions/admin";
import { checkStravaJoinsNow } from "@/lib/actions/strava-joins";
import { requireAdmin } from "@/lib/admin";
import { EVENT_CATEGORY_LABELS, formatDate, type EventCategory } from "@/lib/content-shared";
import { getEventMessages, eventEmailSettings } from "@/lib/event-emails";
import { audienceCounts } from "@/lib/event-email-content";
import { berlinToday, canCheckInOn, formatBerlinDateTime, isEventOver } from "@/lib/participants";
import { isStravaLinkWithoutEvent, stravaGroupEventId } from "@/lib/strava-joins";
import { stravaSyncStatus, type StravaSyncStatus } from "@/lib/strava-sync";

import { loadEventParticipants } from "./participants-data";

export default async function AdminEventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  const { admin } = await requireAdmin();

  const [{ data: event }, { data: tokens }, { participants, failed }, messages] = await Promise.all([
    admin.from("events").select("*").eq("id", id).maybeSingle(),
    admin
      .from("event_checkin_tokens")
      .select("id, token, is_active, created_at")
      .eq("event_id", id)
      .order("created_at", { ascending: false }),
    loadEventParticipants(admin, id),
    getEventMessages(admin, id),
  ]);

  if (!event) notFound();

  const today = berlinToday();
  const isOver = isEventOver(event, today);
  const stravaLinked = !isOver && stravaGroupEventId(event.registration_url) !== null;
  const stravaSync = stravaLinked ? await stravaSyncStatus(admin) : null;
  const isToday = !isOver && canCheckInOn(event, today);
  const dateLabel = event.end_date && event.end_date !== event.event_date
    ? `${formatDate(event.event_date)} – ${formatDate(event.end_date)}`
    : formatDate(event.event_date);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link
        href="/admin/events"
        className="flex w-fit items-center gap-1 text-caption text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        Back to events
      </Link>

      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-h2 text-balance">{event.title}</h1>
          <p className="text-body-small text-muted-foreground">
            {dateLabel}
            {event.city ? ` · ${event.city}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {isOver ? (
              <Badge variant="secondary">Past</Badge>
            ) : isToday ? (
              <Badge className="gap-1.5">
                <span className="yrc-live-dot" aria-hidden="true" />
                Happening today
              </Badge>
            ) : (
              <Badge variant="outline">Upcoming</Badge>
            )}
            {event.recurrence === "weekly" && <Badge variant="outline">Weekly</Badge>}
            <Badge variant="secondary" className="uppercase">
              {EVENT_CATEGORY_LABELS[event.category as EventCategory] ?? event.category}
            </Badge>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-11 gap-1.5 sm:h-8"
            nativeButton={false}
            render={<Link href={`/events/${event.slug}`} target="_blank" rel="noopener" />}
          >
            <ExternalLink aria-hidden="true" />
            View public page
          </Button>
          <ActionForm action={duplicateEvent.bind(null, event.id)}>
            <SubmitButton variant="outline" className="h-11 sm:h-8">
              Duplicate
            </SubmitButton>
          </ActionForm>
        </div>
      </header>

      <AdminUrlTabs
        label="Event sections"
        initial={Array.isArray(tab) ? tab[0] : tab}
        tabs={[
          {
            value: "participants",
            label: `Participants (${participants.length})`,
            content: (
              <div className="flex flex-col gap-6">
                <AdminEventParticipants
                  eventId={event.id}
                  participants={participants}
                  capacity={event.capacity ?? null}
                  isOver={isOver}
                  canCheckIn={canCheckInOn(event, today)}
                  loadFailed={failed}
                  emailsAnchor="emails"
                />
                {stravaSync ? (
                  <StravaJoinsCard
                    eventId={event.id}
                    status={stravaSync}
                    weekly={event.recurrence === "weekly" || Boolean(event.series_slug)}
                    viaStrava={participants.filter((p) => p.viaStrava).length}
                  />
                ) : !isOver && isStravaLinkWithoutEvent(event.registration_url) ? (
                  <Card className="border-dashed">
                    <CardHeader>
                      <CardTitle className="text-body font-semibold">Strava joins</CardTitle>
                      <CardDescription>
                        The Strava link is the club page, not a club event, so joins there can&apos;t
                        show up here. Paste the event&apos;s own link
                        (strava.com/clubs/…/group_events/…) under Details → Registration URL.
                      </CardDescription>
                    </CardHeader>
                  </Card>
                ) : null}
                <AdminEventMessages
                  eventId={event.id}
                  counts={audienceCounts(participants)}
                  isPast={isOver}
                  messages={messages}
                  settings={eventEmailSettings()}
                />
              </div>
            ),
          },
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-body font-semibold">Event details</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AdminEventForm action={updateEvent.bind(null, event.id)} event={event} />
                  </CardContent>
                </Card>
                <Card className="border-destructive/30">
                  <CardHeader>
                    <CardTitle className="text-body font-semibold">Danger zone</CardTitle>
                    <CardDescription>
                      Deleting the event also removes its QR codes, registrations and check-ins. This
                      can&apos;t be undone.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <DeleteEventButton eventId={event.id} title={event.title} />
                  </CardContent>
                </Card>
              </div>
            ),
          },
          {
            value: "qr",
            label: "Check-in QR",
            content: (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-body font-semibold">QR check-in codes</CardTitle>
                  <ActionForm action={createCheckinToken.bind(null, event.id)}>
                    <SubmitButton variant="outline" size="sm">
                      New QR
                    </SubmitButton>
                  </ActionForm>
                </CardHeader>
                <CardContent className="flex flex-col gap-6">
                  {!tokens || tokens.length === 0 ? (
                    <p className="text-caption text-muted-foreground">No QR codes yet — create one.</p>
                  ) : (
                    tokens.map((token) => (
                      <div
                        key={token.id}
                        className="flex flex-col items-center gap-3 rounded-xl border border-border p-4"
                      >
                        {token.is_active ? (
                          <CheckinQr token={token.token} slug={event.slug} siteUrl={SITE_URL} />
                        ) : (
                          <p className="py-6 text-caption text-muted-foreground">This QR code is disabled.</p>
                        )}
                        <div className="flex items-center gap-2">
                          <Badge variant={token.is_active ? "default" : "secondary"}>
                            {token.is_active ? "Active" : "Disabled"}
                          </Badge>
                          <ActionForm action={setCheckinTokenActive.bind(null, token.id, !token.is_active)}>
                            <SubmitButton variant="outline" size="sm">
                              {token.is_active ? "Disable" : "Enable"}
                            </SubmitButton>
                          </ActionForm>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
}

/**
 * Participants tab, events whose "Join with Strava" is a Strava club event:
 * how the opt-in Strava join sync (src/lib/strava-sync.ts) is doing, and
 * "Check now".
 */
function StravaJoinsCard({
  eventId,
  status,
  weekly,
  viaStrava,
}: {
  eventId: string;
  status: StravaSyncStatus;
  weekly: boolean;
  viaStrava: number;
}) {
  const members = `${status.members} ${status.members === 1 ? "member has" : "members have"}`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body font-semibold">Strava joins</CardTitle>
        <CardDescription>
          Members who turned on Strava sync and join this event on the Strava club show up here with a
          “Via Strava” badge; leaving it there takes them off. {members} it on
          {viaStrava > 0 ? `; ${viaStrava} on this list came from Strava` : ""}. Members without it
          aren&apos;t looked at; they register here as usual.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {weekly && (
          <p className="text-caption text-muted-foreground">
            Strava reports only the next date of a repeating event, so each week syncs once it&apos;s the
            next one.
          </p>
        )}
        <p className="text-caption text-muted-foreground">
          Checked twice a day (06:05 and 18:05), and whenever a member with sync on opens this event.
          {status.lastRunAt
            ? ` Last run ${formatBerlinDateTime(status.lastRunAt)}: ${status.lastChecked} checked, ${status.lastChanges} ${status.lastChanges === 1 ? "change" : "changes"}.`
            : " No run yet."}
        </p>
        {status.lastError && <p className="text-caption text-destructive">{status.lastError}</p>}
        <ActionForm action={checkStravaJoinsNow.bind(null, eventId)}>
          <SubmitButton variant="outline" className="h-11 w-fit sm:h-8">
            Check now
          </SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  );
}
