import { CheckCircle2, Clock, Mail, UserRound } from "lucide-react";
import Link from "next/link";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  countParticipants,
  formatBerlinDateTime,
  type Participant,
} from "@/lib/participants";

/**
 * Admin event page: everyone who registered for the event and/or checked in,
 * with their status. Server component — the page loads the rows.
 */
export function AdminEventParticipants({
  participants,
  isPast,
}: {
  participants: Participant[];
  isPast: boolean;
}) {
  const counts = countParticipants(participants);
  const stats: [string, number][] = [
    ["Registered", counts.registered],
    ["Checked in", counts.checkedIn],
    ["Walk-ins", counts.walkIns],
  ];
  if (isPast) stats.push(["No-shows", counts.noShows]);

  return (
    <Card id="participants">
      <CardHeader>
        <CardTitle className="text-body font-semibold">
          Participants ({participants.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border px-3 py-2">
              <dt className="text-caption text-muted-foreground">{label}</dt>
              <dd className="text-h3 font-bold">{value}</dd>
            </div>
          ))}
        </dl>

        {participants.length === 0 ? (
          <p className="text-caption text-muted-foreground">
            {isPast
              ? "Nobody registered or checked in."
              : "No registrations yet. Members appear here as soon as they register on the event page."}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border" aria-label="Participants">
            {participants.map((p) => (
              <li
                key={p.profileId}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar>
                    {p.avatarUrl && <AvatarImage src={p.avatarUrl} alt="" />}
                    <AvatarFallback>{p.initials}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <Link
                      href={`/admin/members/${p.profileId}`}
                      className="block truncate text-body-small font-medium hover:underline"
                    >
                      {p.name}
                    </Link>
                    {p.email ? (
                      <a
                        href={`mailto:${p.email}`}
                        className="flex items-center gap-1 truncate text-caption text-muted-foreground hover:text-foreground"
                      >
                        <Mail className="size-3 shrink-0" aria-hidden="true" />
                        {p.email}
                      </a>
                    ) : (
                      <p className="flex items-center gap-1 text-caption text-muted-foreground">
                        <UserRound className="size-3 shrink-0" aria-hidden="true" />
                        Strava sign-in, no email
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 pl-11 sm:pl-0">
                  {p.registeredAt && (
                    <span className="text-caption text-muted-foreground">
                      Registered {formatBerlinDateTime(p.registeredAt)}
                    </span>
                  )}
                  <ParticipantStatusBadge participant={p} isPast={isPast} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ParticipantStatusBadge({ participant: p, isPast }: { participant: Participant; isPast: boolean }) {
  if (p.status === "waitlisted") {
    return (
      <Badge variant="secondary" className="gap-1">
        <Clock aria-hidden="true" />
        Waitlist #{p.waitlistPosition}
      </Badge>
    );
  }
  if (p.status === "registered") {
    return (
      <Badge variant={isPast ? "destructive" : "outline"} className="gap-1">
        <Clock aria-hidden="true" />
        {isPast ? "No-show" : "Not checked in"}
      </Badge>
    );
  }
  return (
    <Badge className="gap-1">
      <CheckCircle2 aria-hidden="true" />
      {p.status === "walk_in" ? "Walk-in" : "Checked in"} {formatBerlinDateTime(p.checkedInAt!)}
    </Badge>
  );
}
