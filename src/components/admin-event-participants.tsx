"use client";

import {
  CheckCircle2,
  Clock,
  Download,
  EllipsisVertical,
  ListPlus,
  LoaderCircle,
  Mail,
  Search,
  ShieldCheck,
  Trash2,
  Undo2,
  UserCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";

import { useRunAction } from "@/components/admin-action-form";
import { AddParticipantDialog } from "@/components/admin-event-add-participant";
import { FillMeter } from "@/components/admin-event-fill";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";
import {
  adminCancelRegistration,
  adminCheckIn,
  adminSetRegistrationStatus,
  adminUndoCheckIn,
} from "@/lib/actions/participants-admin";
import {
  countParticipants,
  filterCounts,
  filterLabel,
  filterParticipants,
  fillRatio,
  formatBerlinDateTime,
  participantActions,
  PARTICIPANT_FILTERS,
  type Participant,
  type ParticipantFilter,
} from "@/lib/participants";
import { cn } from "@/lib/utils";

export interface AdminEventParticipantsProps {
  eventId: string;
  participants: Participant[];
  /** Spots for confirmed members; null = unlimited. */
  capacity: number | null;
  /** The event is over (Berlin day after the last day): no waitlist moves or new sign-ups. */
  isOver: boolean;
  /** The Berlin event day has begun: manual check-in is open (computed on the server). */
  canCheckIn: boolean;
  /** A query failed, so the list may be incomplete. */
  loadFailed?: boolean;
  /** Element id of the Emails card on the page; shows an "Email" shortcut to it. */
  emailsAnchor?: string;
}

/**
 * Admin event page, Participants tab: stats, search + filter chips, one row
 * per member with check-in / waitlist / remove actions, "Add participant"
 * and CSV export. The server page loads the rows; every action is a server
 * action that revalidates this page, so the list refreshes in the same
 * round trip (the row stays in its pending state until then).
 */
export function AdminEventParticipants({
  eventId,
  participants,
  capacity,
  isOver,
  canCheckIn,
  loadFailed = false,
  emailsAnchor,
}: AdminEventParticipantsProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ParticipantFilter>("all");

  const counts = countParticipants(participants);
  const chipCounts = filterCounts(participants);
  const visible = filterParticipants(participants, filter, query);
  const ratio = fillRatio({ capacity, registered: counts.registered });
  const isFull = capacity !== null && counts.registered >= capacity;

  const stats: { label: string; value: number; suffix?: string }[] = [
    { label: "Confirmed", value: counts.registered, suffix: capacity ? `/ ${capacity}` : undefined },
    { label: "Waitlist", value: counts.waitlisted },
    { label: "Checked in", value: counts.checkedIn },
    { label: "Walk-ins", value: counts.walkIns },
  ];
  if (isOver) stats.push({ label: "No-shows", value: counts.noShows });

  // How each member already on the list shows up in the "Add participant" search.
  const known: Record<string, string> = {};
  for (const p of participants) known[p.profileId] = shortStatus(p);

  const filtered = query.trim() !== "" || filter !== "all";

  return (
    <Card id="participants">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-body font-semibold">Participants ({participants.length})</CardTitle>
          <CardDescription>
            {isOver
              ? "This event is over. You can still fix check-ins and remove registrations."
              : capacity
              ? isFull
                ? `Full (${capacity} spots) — new sign-ups join the waitlist.`
                : `${capacity - counts.registered} of ${capacity} spots left.`
              : "Unlimited spots."}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Jumps to the Emails card under this list (AdminEventMessages). */}
          {emailsAnchor && (
            <Button
              variant="outline"
              className="h-11 gap-1.5 sm:h-8"
              nativeButton={false}
              render={<a href={`#${emailsAnchor}`} />}
            >
              <Mail aria-hidden="true" />
              Email
            </Button>
          )}
          <Button
            variant="outline"
            className="h-11 gap-1.5 sm:h-8"
            nativeButton={false}
            render={<a href={`/admin/events/${eventId}/participants.csv`} download />}
          >
            <Download aria-hidden="true" />
            Export CSV
          </Button>
          <AddParticipantDialog
            eventId={eventId}
            isOver={isOver}
            canCheckIn={canCheckIn}
            isFull={isFull}
            known={known}
          />
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {loadFailed && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-caption text-destructive">
            Some participants couldn&apos;t be loaded. Refresh the page in a minute.
          </p>
        )}

        <dl className={cn("grid grid-cols-2 gap-3", stats.length === 5 ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
          {stats.map((stat, i) => (
            <div
              key={stat.label}
              className={cn(
                "flex flex-col gap-1 rounded-lg border border-border px-3 py-2",
                i === 0 && stats.length % 2 === 1 && "col-span-2 sm:col-span-1",
              )}
            >
              <dt className="text-caption text-muted-foreground">{stat.label}</dt>
              <dd className="flex items-baseline gap-1">
                <span className="text-h3 font-bold tabular-nums">{stat.value}</span>
                {stat.suffix && (
                  <span className="text-caption text-muted-foreground tabular-nums">{stat.suffix}</span>
                )}
              </dd>
              {i === 0 && ratio !== null && <FillMeter ratio={ratio} label={`${counts.registered} of ${capacity} spots taken`} />}
            </div>
          ))}
        </dl>

        {participants.length > 0 && (
          <div className="flex flex-col gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or email"
                aria-label="Search participants"
                className="h-11 pl-8 sm:h-9"
              />
            </div>
            <div
              role="group"
              aria-label="Filter participants"
              className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible"
            >
              {PARTICIPANT_FILTERS.map((f) => (
                <Button
                  key={f}
                  variant={filter === f ? "default" : "outline"}
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className="h-11 shrink-0 gap-1.5 rounded-full px-3 sm:h-8"
                >
                  {filterLabel(f, isOver)}
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-caption tabular-nums",
                      filter === f ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {chipCounts[f]}
                  </span>
                </Button>
              ))}
            </div>
          </div>
        )}

        <p aria-live="polite" className="sr-only">
          {filtered ? `${visible.length} of ${participants.length} participants shown` : ""}
        </p>

        {participants.length === 0 ? (
          <p className="text-caption text-muted-foreground">
            {isOver
              ? "Nobody registered or checked in."
              : "No registrations yet. Members appear here as soon as they register on the event page — or add someone yourself."}
          </p>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-start gap-2 py-2">
            <p className="text-caption text-muted-foreground">Nobody matches.</p>
            <Button
              variant="outline"
              size="sm"
              className="h-11 sm:h-7"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Clear search and filter
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border" aria-label="Participants">
            {visible.map((p) => (
              <ParticipantRow
                key={p.profileId}
                eventId={eventId}
                participant={p}
                isOver={isOver}
                canCheckIn={canCheckIn}
                hasCapacity={capacity !== null}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** "Confirmed" / "Waitlist #2" / "Checked in" / "Walk-in" for the add dialog. */
function shortStatus(p: Participant): string {
  if (p.status === "walk_in") return "Walk-in";
  if (p.checkedInAt) return "Checked in";
  if (p.registrationStatus === "waitlisted") return `Waitlist #${p.waitlistPosition}`;
  return "Confirmed";
}

function ParticipantRow({
  eventId,
  participant: p,
  isOver,
  canCheckIn,
  hasCapacity,
}: {
  eventId: string;
  participant: Participant;
  isOver: boolean;
  canCheckIn: boolean;
  hasCapacity: boolean;
}) {
  const run = useRunAction();
  const [pending, startTransition] = useTransition();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const actions = participantActions(p, { canCheckIn, isOver, hasCapacity });

  function act(call: () => Promise<ActionResult>) {
    startTransition(async () => {
      await run(call);
    });
  }

  const checkIn = () => act(() => adminCheckIn(eventId, p.profileId));

  return (
    <li
      aria-busy={pending}
      className={cn(
        "flex flex-col gap-2 py-3 transition-opacity sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        pending && "opacity-60",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <Avatar className="mt-0.5">
          {p.avatarUrl && <AvatarImage src={p.avatarUrl} alt="" />}
          <AvatarFallback>{p.initials}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            href={`/admin/members/${p.profileId}`}
            className="truncate text-body-small font-medium hover:underline"
          >
            {p.name}
          </Link>
          {p.email ? (
            <a
              href={`mailto:${p.email}`}
              className="flex min-w-0 items-center gap-1 text-caption text-muted-foreground hover:text-foreground"
            >
              <Mail className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{p.email}</span>
            </a>
          ) : (
            <p className="flex items-center gap-1 text-caption text-muted-foreground">
              <UserRound className="size-3 shrink-0" aria-hidden="true" />
              Strava sign-in, no email
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {p.registeredAt && (
              <span className="text-caption text-muted-foreground">
                {p.registrationStatus === "waitlisted" ? "On the waitlist since" : "Registered"}{" "}
                {formatBerlinDateTime(p.registeredAt)}
              </span>
            )}
            {p.addedByAdmin && <AuditBadge>Added by admin</AuditBadge>}
            {p.viaStrava && <AuditBadge>Via Strava</AuditBadge>}
            {p.checkedInByAdmin && <AuditBadge>Manual check-in</AuditBadge>}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
        <ParticipantStatusBadge participant={p} isOver={isOver} />
        <div className="ml-auto flex items-center gap-1 sm:ml-0">
          {actions.checkIn && (
            <Button
              variant="outline"
              className="h-11 gap-1.5 sm:h-8"
              disabled={pending}
              onClick={checkIn}
              aria-label={`Check in ${p.name}`}
            >
              {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <UserCheck aria-hidden="true" />}
              Check in
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={pending}
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 sm:size-8"
                  aria-label={`More actions for ${p.name}`}
                />
              }
            >
              {pending && !actions.checkIn ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <EllipsisVertical aria-hidden="true" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-60 **:data-[slot=dropdown-menu-item]:min-h-11 sm:**:data-[slot=dropdown-menu-item]:min-h-8"
            >
              {actions.checkIn && (
                <DropdownMenuItem onClick={checkIn}>
                  <UserCheck aria-hidden="true" />
                  Check in
                </DropdownMenuItem>
              )}
              {!actions.checkIn && !p.checkedInAt && (
                <DropdownMenuItem disabled>
                  <UserCheck aria-hidden="true" />
                  Check-in opens on the event day
                </DropdownMenuItem>
              )}
              {actions.undoCheckIn && (
                <DropdownMenuItem onClick={() => act(() => adminUndoCheckIn(eventId, p.profileId))}>
                  <Undo2 aria-hidden="true" />
                  Undo check-in
                </DropdownMenuItem>
              )}
              {actions.confirm && (
                <DropdownMenuItem onClick={() => act(() => adminSetRegistrationStatus(eventId, p.profileId, "confirmed"))}>
                  <ShieldCheck aria-hidden="true" />
                  Confirm spot
                </DropdownMenuItem>
              )}
              {actions.waitlist && (
                <DropdownMenuItem onClick={() => act(() => adminSetRegistrationStatus(eventId, p.profileId, "waitlisted"))}>
                  <ListPlus aria-hidden="true" />
                  Move to waitlist
                </DropdownMenuItem>
              )}
              {actions.remove && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setConfirmRemove(true)}>
                    <Trash2 aria-hidden="true" />
                    Remove registration
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {p.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeDescription(p, isOver)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 sm:h-8">Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 sm:h-8"
              onClick={() => {
                setConfirmRemove(false);
                act(() => adminCancelRegistration(eventId, p.profileId));
              }}
            >
              Remove registration
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function removeDescription(p: Participant, isOver: boolean): string {
  const parts = ["Their registration for this event is deleted."];
  if (p.registrationStatus === "confirmed" && !isOver) {
    parts.push("If anyone is on the waitlist, the first person gets their spot.");
  }
  if (p.checkedInAt) parts.push("Their check-in and points stay (they become a walk-in).");
  return parts.join(" ");
}

function AuditBadge({ children }: { children: ReactNode }) {
  return (
    <Badge variant="outline" className="h-4.5 border-dashed px-1.5 text-[0.6875rem] font-normal text-muted-foreground">
      {children}
    </Badge>
  );
}

function ParticipantStatusBadge({ participant: p, isOver }: { participant: Participant; isOver: boolean }) {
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
      <Badge variant={isOver ? "destructive" : "outline"} className="gap-1">
        <Clock aria-hidden="true" />
        {isOver ? "No-show" : "Not checked in"}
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
