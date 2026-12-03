"use client";

import { Check, LoaderCircle, Search, UserPlus } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition, type KeyboardEvent } from "react";

import { useRunAction } from "@/components/admin-action-form";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  adminCheckIn,
  adminRegisterMember,
  searchMembers,
  type MemberSearchHit,
} from "@/lib/actions/participants-admin";
import { initialsOf, UNNAMED_MEMBER } from "@/lib/participants";
import { cn } from "@/lib/utils";

interface AddParticipantProps {
  eventId: string;
  /** Over: adding someone records a (walk-in) check-in instead of a registration. */
  isOver: boolean;
  /** The event day has begun: offer "Check in now". */
  canCheckIn: boolean;
  /** Confirmed spots are all taken: offer "Confirm even if full". */
  isFull: boolean;
  /** Members already on the list → how they show (e.g. "Waitlist #2"). */
  known: Record<string, string>;
}

/** "Add participant" button + dialog with a member search picker. */
export function AddParticipantDialog(props: AddParticipantProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="h-11 gap-1.5 sm:h-8" />}>
        <UserPlus aria-hidden="true" />
        Add participant
      </DialogTrigger>
      {/* Mounted only while open, so every opening starts fresh. */}
      <DialogContent className="sm:max-w-md">
        <AddParticipantForm {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

const SEARCH_DELAY_MS = 250;

function AddParticipantForm({
  eventId,
  isOver,
  canCheckIn,
  isFull,
  known,
  onDone,
}: AddParticipantProps & { onDone: () => void }) {
  const run = useRunAction();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<MemberSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [active, setActive] = useState(-1);
  const [selected, setSelected] = useState<MemberSearchHit | null>(null);
  const [confirmFull, setConfirmFull] = useState(false);
  const [checkInNow, setCheckInNow] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);
  const listId = useId();
  const optionId = (id: string) => `${listId}-${id}`;

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Already on this event's list (from the page) or registered meanwhile (from the search). */
  function statusOf(hit: MemberSearchHit): string | null {
    if (known[hit.id]) return known[hit.id];
    if (hit.registration === "confirmed") return "Confirmed";
    if (hit.registration === "waitlisted") return "On the waitlist";
    return null;
  }

  function onQueryChange(value: string) {
    setQuery(value);
    setActive(-1);
    setSearchFailed(false);
    clearTimeout(timer.current);
    const request = ++latest.current;
    const term = value.trim();
    if (term.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      let found: MemberSearchHit[] = [];
      let failed = false;
      try {
        found = await searchMembers(term, eventId);
      } catch {
        failed = true;
      }
      if (request !== latest.current) return; // a newer search is on its way
      setHits(found);
      setSearchFailed(failed);
      setSearching(false);
      setActive(found.findIndex((hit) => !statusOf(hit)));
    }, SEARCH_DELAY_MS);
  }

  function choose(hit: MemberSearchHit) {
    if (statusOf(hit)) return;
    setSelected(hit);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (hits.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + hits.length) % hits.length);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : hits.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const hit = hits[active];
      if (hit) choose(hit);
    }
  }

  function submit() {
    const member = selected;
    if (!member || pending) return;
    startTransition(async () => {
      const result = await run(() =>
        isOver
          ? adminCheckIn(eventId, member.id)
          : adminRegisterMember(eventId, member.id, {
              confirm: isFull && confirmFull,
              checkIn: canCheckIn && checkInNow,
            }),
      );
      if (result.ok) onDone();
    });
  }

  const activeHit = hits[active];
  const showList = hits.length > 0;
  const term = query.trim();

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add participant</DialogTitle>
        <DialogDescription>
          {isOver
            ? "This event is over. Pick a member to record their check-in (walk-in) with the usual points."
            : isFull
              ? "Find a member by name or email. The event is full, so they join the waitlist unless you confirm them anyway."
              : "Find a member by name or email to register them for this event."}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            role="combobox"
            aria-label="Search members"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={showList && activeHit ? optionId(activeHit.id) : undefined}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Name or email"
            autoComplete="off"
            className="h-11 pl-8 sm:h-9"
          />
          {searching && (
            <LoaderCircle
              className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </div>

        <ul
          id={listId}
          role="listbox"
          aria-label="Members"
          className={cn("flex max-h-64 flex-col gap-0.5 overflow-y-auto", !showList && "hidden")}
        >
          {hits.map((hit, i) => {
            const status = statusOf(hit);
            const isSelected = selected?.id === hit.id;
            return (
              <li
                key={hit.id}
                id={optionId(hit.id)}
                role="option"
                aria-selected={isSelected}
                aria-disabled={status ? true : undefined}
                onClick={() => choose(hit)}
                onMouseMove={() => setActive(i)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5",
                  i === active && "bg-muted",
                  isSelected && "ring-2 ring-primary ring-inset",
                  status && "cursor-not-allowed opacity-60",
                )}
              >
                <Avatar size="sm">
                  {hit.avatarUrl && <AvatarImage src={hit.avatarUrl} alt="" />}
                  <AvatarFallback className="text-[0.625rem]">{initialsOfName(hit.name)}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body-small font-medium">{hit.name}</span>
                  <span className="truncate text-caption text-muted-foreground">
                    {hit.email ?? "Strava sign-in, no email"}
                  </span>
                </div>
                {status ? (
                  <span className="shrink-0 text-caption text-muted-foreground">{status}</span>
                ) : (
                  isSelected && <Check className="size-4 shrink-0" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>

        <p className="text-caption text-muted-foreground" aria-live="polite">
          {searchFailed
            ? "The search didn't work. Try again."
            : term.length < 2
              ? "Type at least 2 letters."
              : !searching && hits.length === 0
                ? "No member matches."
                : selected
                  ? `Selected: ${selected.name}`
                  : showList
                    ? "Choose a member (↑ ↓ and Enter work too)."
                    : ""}
        </p>

        {!isOver && (isFull || canCheckIn) && (
          <fieldset className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-caption font-medium">Options</legend>
            {isFull && (
              <label className="flex min-h-11 items-start gap-2.5 text-body-small sm:min-h-0">
                <input
                  type="checkbox"
                  checked={confirmFull}
                  onChange={(e) => setConfirmFull(e.target.checked)}
                  className="mt-1 size-4 accent-foreground"
                />
                <span>
                  Confirm even if full
                  <span className="block text-caption text-muted-foreground">
                    Gives them a spot above the capacity instead of a waitlist place.
                  </span>
                </span>
              </label>
            )}
            {canCheckIn && (
              <label className="flex min-h-11 items-start gap-2.5 text-body-small sm:min-h-0">
                <input
                  type="checkbox"
                  checked={checkInNow}
                  onChange={(e) => setCheckInNow(e.target.checked)}
                  className="mt-1 size-4 accent-foreground"
                />
                <span>
                  Check in now
                  <span className="block text-caption text-muted-foreground">
                    Marks them as here and awards the usual check-in points.
                  </span>
                </span>
              </label>
            )}
          </fieldset>
        )}
      </div>

      <DialogFooter>
        <DialogClose render={<Button variant="outline" className="h-11 sm:h-8" />}>Cancel</DialogClose>
        <Button className="h-11 gap-1.5 sm:h-8" disabled={!selected || pending} onClick={submit}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
          {isOver ? "Record check-in" : selected ? `Add ${selected.name.split(" ")[0]}` : "Add participant"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** MemberSearchHit carries the display name only; split it back for initials. */
function initialsOfName(name: string) {
  if (name === UNNAMED_MEMBER) return initialsOf(null);
  const [first = "", ...rest] = name.split(" ");
  return initialsOf({ first_name: first, last_name: rest.at(-1) ?? "" });
}
