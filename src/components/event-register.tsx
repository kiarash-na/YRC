"use client";

import { CheckCircle2, Hourglass } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { registerForEvent, unregisterFromEvent } from "@/lib/actions/registration";
import { checkMyStravaJoins, setMyStravaJoinSync } from "@/lib/actions/strava-joins";
import {
  availabilityNote,
  isFewSpots,
  mineAfterRegister,
  registerCta,
  registerState,
  registrationErrorMessage,
  waitlistMessage,
  waitlistPlace,
  type Availability,
  type MyRegistration,
} from "@/lib/registration-state";
import { joinNotice, type JoinChange } from "@/lib/strava-joins";
import { cn } from "@/lib/utils";
import type { RegistrationView } from "@/lib/viewer";

/** Query flag the login round-trip carries back: "register me on arrival". */
const REGISTER_PARAM = "register";

/** Fresh counts and the member's own places, in one request. Null when it failed. */
async function askView(ids: string[]): Promise<RegistrationView | null> {
  try {
    const answer = await fetch(`/api/registrations?ids=${ids.join(",")}`, { cache: "no-store" });
    return answer.ok ? ((await answer.json()) as RegistrationView) : null;
  } catch {
    return null;
  }
}

/** Asks once more after a short pause: a failure would make a member look like a guest. */
async function loadView(ids: string[]): Promise<RegistrationView | null> {
  const view = await askView(ids);
  if (view) return view;
  await new Promise((resolve) => setTimeout(resolve, 800));
  return askView(ids);
}

/** Guests go to login and come back to this date's page, registering on arrival. */
export function registerLoginHref(slug: string): string {
  return `/login?next=${encodeURIComponent(`/events/${slug}?${REGISTER_PARAM}=1`)}`;
}

export interface RegisterTarget {
  id: string;
  slug: string;
}

type Viewer = "unknown" | "guest" | "member";

interface Notice {
  eventId: string;
  tone: "error" | "success";
  text: string;
}

/** The member's Strava join sync (migration 0021), for events that link a Strava club event. */
export interface StravaSyncView {
  /** Strava is linked with a stored token, so the sync can be turned on. */
  linked: boolean;
  enabled: boolean;
}

export interface EventRegistrations {
  /** Resolved client-side: the event pages are ISR-cached. */
  viewer: Viewer;
  /** The account has a real email (Strava sign-ins only have a placeholder). */
  canEmail: boolean;
  /** The member's registrations among the events, by event id. */
  mine: Record<string, MyRegistration>;
  /** Capacity + counts by event id (server-rendered, refreshed on mount and after every change). */
  availability: Record<string, Availability>;
  /** The member just joined this event's waitlist from this page. */
  justWaitlisted: string | null;
  notice: Notice | null;
  isPending: (eventId: string, action: "register" | "unregister") => boolean;
  register: (target: RegisterTarget) => void;
  unregister: (target: RegisterTarget, onSettled?: () => void) => void;
  /** Null until known, or when the events don't link a Strava club event. */
  strava: StravaSyncView | null;
  /** What a Strava check changed on this page (shown under the box). */
  stravaNotice: Notice | null;
  stravaPending: boolean;
  enableStravaSync: (target: RegisterTarget) => void;
}

export interface EventRegistrationOptions {
  /** The events link a Strava club event: offer and run the member's Strava join sync. */
  stravaJoinable?: boolean;
}

/**
 * Registration state for one event or a weekly series' open dates, loaded
 * in one request: fresh availability for everyone and, for members, their own
 * registrations + waitlist places. Also runs the login round-trip: a guest arriving
 * with ?register=1 continues to login; a member arriving with it is
 * registered for `autoTarget` (the page's own date). The flag is then
 * stripped from the URL so a refresh or share doesn't carry it along.
 *
 * With `stravaJoinable`, a member who turned on the Strava join sync is
 * checked against their own Strava joins (throttled on the server) and the
 * page shows what that changed; a Strava-linked member who hasn't is
 * offered the switch.
 */
export function useEventRegistrations(
  targets: RegisterTarget[],
  initialAvailability: Record<string, Availability>,
  autoTarget: RegisterTarget | null,
  { stravaJoinable = false }: EventRegistrationOptions = {},
): EventRegistrations {
  const router = useRouter();
  const [viewer, setViewer] = useState<Viewer>("unknown");
  const [canEmail, setCanEmail] = useState(true);
  const [mine, setMine] = useState<Record<string, MyRegistration>>({});
  const [availability, setAvailability] = useState(initialAvailability);
  const [justWaitlisted, setJustWaitlisted] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<{ eventId: string; action: "register" | "unregister" } | null>(null);
  const [pending, startTransition] = useTransition();
  const [strava, setStrava] = useState<StravaSyncView | null>(null);
  const [stravaNotice, setStravaNotice] = useState<Notice | null>(null);
  const [stravaPending, startStravaTransition] = useTransition();

  /** Re-read the member's registrations and the counts after a Strava change. */
  const reloadOwn = async (ids: string[]) => {
    const view = await loadView(ids);
    if (!view) return;
    if (view.member) setMine(view.member.mine);
    setAvailability((current) => ({ ...current, ...view.availability }));
  };

  /** Tell the member about the first change among this page's events. */
  const showStravaChanges = (changes: JoinChange[], ids: string[], fallback?: Notice) => {
    const preferred = autoTarget?.id;
    const relevant = changes.filter((c) => ids.includes(c.eventId) && joinNotice(c.status));
    const change = relevant.find((c) => c.eventId === preferred) ?? relevant[0];
    const text = change ? joinNotice(change.status) : null;
    if (change && text) setStravaNotice({ eventId: change.eventId, tone: "success", text });
    else if (fallback) setStravaNotice(fallback);
    return relevant.length > 0;
  };

  const enableStravaSync = (target: RegisterTarget) => {
    setStravaNotice(null);
    startStravaTransition(async () => {
      const result = await setMyStravaJoinSync(true).catch(() => ({ status: "error" as const }));
      if (result.status === "not_authenticated") {
        router.push(`/login?next=${encodeURIComponent(`/events/${target.slug}`)}`);
        return;
      }
      if (result.status !== "enabled") {
        setStravaNotice({
          eventId: target.id,
          tone: "error",
          text:
            result.status === "no_strava"
              ? "Log in with Strava first, then turn this on."
              : "Couldn't turn on Strava sync. Try again in a minute.",
        });
        return;
      }
      setStrava({ linked: true, enabled: true });
      const ids = targets.map((t) => t.id);
      const changed = showStravaChanges(result.changes, ids, {
        eventId: target.id,
        tone: "success",
        text: "Strava sync is on. When you join a YRC event on Strava, you show up on its list here.",
      });
      if (changed) await reloadOwn(ids);
    });
  };

  const setCounts = (eventId: string, counts: Availability | null) => {
    if (counts) setAvailability((current) => ({ ...current, [eventId]: counts }));
  };

  const register = (target: RegisterTarget) => {
    setNotice(null);
    setBusy({ eventId: target.id, action: "register" });
    startTransition(async () => {
      const result = await registerForEvent(target.id).catch(() => null);
      if (!result) {
        setNotice({ eventId: target.id, tone: "error", text: registrationErrorMessage("error", "register") ?? "Couldn't register you." });
        return;
      }
      if (result.status === "not_authenticated") {
        router.push(registerLoginHref(target.slug));
        return;
      }
      const next = mineAfterRegister(result);
      if (!next || (result.status !== "registered" && result.status !== "waitlisted")) {
        setNotice({
          eventId: target.id,
          tone: "error",
          text: registrationErrorMessage(result.status, "register") ?? "Couldn't register you.",
        });
        return;
      }
      setViewer("member");
      setMine((current) => ({ ...current, [target.id]: next }));
      setCounts(target.id, result.availability);
      if (result.status === "waitlisted") {
        setJustWaitlisted(target.id);
        const place = waitlistPlace(result.position);
        setNotice({
          eventId: target.id,
          tone: "success",
          text: `The event is full, so you're ${place ? `${place} ` : ""}on the waitlist.`,
        });
      } else {
        setNotice({ eventId: target.id, tone: "success", text: "You're registered. See you at the start line." });
      }
    });
  };

  const unregister = (target: RegisterTarget, onSettled?: () => void) => {
    const wasWaitlisted = mine[target.id]?.status === "waitlisted";
    setNotice(null);
    setBusy({ eventId: target.id, action: "unregister" });
    startTransition(async () => {
      const result = await unregisterFromEvent(target.id).catch(() => null);
      onSettled?.();
      if (!result) {
        setNotice({ eventId: target.id, tone: "error", text: registrationErrorMessage("error", "unregister") ?? "Couldn't unregister you." });
        return;
      }
      if (result.status === "not_authenticated") {
        router.push(registerLoginHref(target.slug));
        return;
      }
      if (result.status !== "unregistered") {
        setNotice({
          eventId: target.id,
          tone: "error",
          text: registrationErrorMessage(result.status, "unregister") ?? "Couldn't unregister you.",
        });
        return;
      }
      setMine((current) => {
        const next = { ...current };
        delete next[target.id];
        return next;
      });
      setCounts(target.id, result.availability);
      setJustWaitlisted((current) => (current === target.id ? null : current));
      setNotice({
        eventId: target.id,
        tone: "success",
        text: wasWaitlisted ? "You've left the waitlist." : "Your registration is cancelled.",
      });
    });
  };

  const idsKey = targets.map((t) => t.id).join(",");
  useEffect(() => {
    let cancelled = false;
    const ids = idsKey.split(",").filter(Boolean);
    const url = new URL(window.location.href);
    const wantsRegister = url.searchParams.get(REGISTER_PARAM) === "1";
    if (url.searchParams.has(REGISTER_PARAM)) {
      // One-shot flag: drop it so a refresh/share doesn't carry it along.
      url.searchParams.delete(REGISTER_PARAM);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }

    (async () => {
      // The page may be up to one cache window old: fresh counts for everyone.
      const view = await loadView(ids);
      if (cancelled) return;
      if (view) setAvailability((current) => ({ ...current, ...view.availability }));

      if (!view?.member) {
        setViewer("guest");
        // Came from a "Register" button elsewhere: continue to login (and
        // back here, registered) instead of making them click twice.
        // Without an answer we don't know who it is: the action does, and
        // sends guests to login itself. Login would send a member straight
        // back here, in a circle.
        if (wantsRegister && autoTarget) {
          if (view) router.push(registerLoginHref(autoTarget.slug));
          else register(autoTarget);
        }
        return;
      }

      const own = view.member.mine;
      setCanEmail(view.member.canEmail);
      setMine(own);
      setViewer("member");
      if (wantsRegister && autoTarget && !own[autoTarget.id]) register(autoTarget);

      if (!stravaJoinable) return;
      const state = view.member.strava;
      setStrava(state);
      if (!state.enabled) return;
      // Joined (or left) on Strava since the last check? Apply it now.
      const check = await checkMyStravaJoins().catch(() => ({ status: "error" as const }));
      if (cancelled || check.status !== "checked") return;
      if (showStravaChanges(check.changes, ids)) await reloadOwn(ids);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per set of events
  }, [idsKey]);

  return {
    viewer,
    canEmail,
    mine,
    availability,
    justWaitlisted,
    notice,
    isPending: (eventId, action) => pending && busy?.eventId === eventId && busy.action === action,
    register,
    unregister,
    strava,
    stravaNotice,
    stravaPending,
    enableStravaSync,
  };
}

/** A title like "Trails. Skills. Coffee." already ends the sentence. */
const fullStop = (text: string) => (/[.!?…]$/.test(text.trim()) ? "" : ".");

interface RegisterPanelProps {
  event: RegisterTarget;
  /** Named in the cancel confirmation. */
  title?: string;
  registrations: EventRegistrations;
}

/**
 * The Register box for one event (the event page's primary CTA):
 *
 *  open        Register (+ "8 of 20 spots left" / "Only 2 spots left" when
 *              the event has a capacity). Guests follow the login link and
 *              come back registered; members register in place.
 *  full        Join the waitlist + "Event is full — 3 on the waitlist".
 *  registered  green-tick confirmation + Unregister (confirm dialog).
 *  waitlisted  "Waitlist #3" + Leave waitlist (confirm dialog), with
 *              "You're #3 on the waitlist — we'll email you if a spot opens".
 *
 * The link works without JS (login then bounces straight back with the flag).
 */
export function RegisterPanel({ event, title, registrations }: RegisterPanelProps) {
  const { viewer, canEmail, mine, availability, justWaitlisted, notice, isPending, register, unregister } =
    registrations;
  const [confirmOpen, setConfirmOpen] = useState(false);

  const state = registerState(mine[event.id], availability[event.id]);
  const ownNotice = notice?.eventId === event.id ? notice : null;
  const error = ownNotice?.tone === "error" ? ownNotice.text : null;
  const loginHref = registerLoginHref(event.slug);
  const registering = isPending(event.id, "register");
  const cancelling = isPending(event.id, "unregister");

  let content: ReactNode;
  if (state.kind === "registered" || state.kind === "waitlisted") {
    const waitlisted = state.kind === "waitlisted";
    const place = waitlisted ? waitlistPlace(state.position) : "";
    content = (
      <>
        <div className="flex flex-col gap-2 sm:flex-row lg:flex-col xl:flex-row">
          <div
            role="status"
            className={cn(
              "flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border px-4 text-body-small font-semibold tracking-wider uppercase",
              waitlisted
                ? "border-yrc-accent bg-yrc-accent/15 text-foreground"
                : "border-green-600/30 bg-green-600/5 text-green-700 dark:text-green-500",
            )}
          >
            {waitlisted ? (
              <Hourglass className="size-5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="yrc-tick size-5 shrink-0" aria-hidden="true" />
            )}
            {waitlisted ? (place ? `Waitlist ${place}` : "On the waitlist") : <>You&apos;re registered</>}
          </div>
          <AlertDialog open={confirmOpen} onOpenChange={(open) => !cancelling && setConfirmOpen(open)}>
            <AlertDialogTrigger
              render={
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 px-6 tracking-wider uppercase"
                  disabled={cancelling}
                />
              }
            >
              {cancelling ? (waitlisted ? "Leaving…" : "Unregistering…") : waitlisted ? "Leave waitlist" : "Unregister"}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-h4">
                  {waitlisted ? "Leave the waitlist?" : "Unregister from this event?"}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-body-small">
                  {waitlisted ? (
                    <>
                      You&apos;ll lose your place{place ? ` (${place})` : ""} on the waitlist
                      {title ? (
                        <>
                          {" "}
                          for <strong>{title}</strong>
                          {fullStop(title)}
                        </>
                      ) : (
                        "."
                      )}{" "}
                      If you join again, you&apos;ll start at the back.
                    </>
                  ) : (
                    <>
                      {title ? (
                        <>
                          You&apos;ll give up your spot at <strong>{title}</strong>
                          {fullStop(title)}
                        </>
                      ) : (
                        "You'll give up your spot at this event."
                      )}{" "}
                      You can register again any time before it starts, if there&apos;s still space.
                    </>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={cancelling}>
                  {waitlisted ? "Stay on the waitlist" : "Keep my spot"}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90"
                  disabled={cancelling}
                  onClick={() => unregister(event, () => setConfirmOpen(false))}
                >
                  {cancelling ? (waitlisted ? "Leaving…" : "Unregistering…") : waitlisted ? "Yes, leave" : "Yes, unregister"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
        {error ? (
          <p className="text-caption text-destructive" role="alert">
            {error}
          </p>
        ) : waitlisted ? (
          <p className="text-body-small text-muted-foreground">
            {justWaitlisted === event.id && (
              <strong className="font-semibold text-foreground">The event is full. </strong>
            )}
            {waitlistMessage(state.position, canEmail)}
          </p>
        ) : (
          <p className="text-body-small text-muted-foreground">See you at the start line.</p>
        )}
      </>
    );
  } else {
    const note = availabilityNote(state);
    const cta = registerCta(state);
    content = (
      <>
        <Button
          size="lg"
          className="h-12 w-full text-body font-semibold tracking-wider uppercase"
          disabled={registering}
          render={
            <a
              href={loginHref}
              onClick={(e) => {
                // Members register in place; guests (and "unknown" before the
                // session check resolves) follow the login link.
                if (viewer === "member") {
                  e.preventDefault();
                  register(event);
                }
              }}
            />
          }
          nativeButton={false}
        >
          {registering ? (state.kind === "full" ? "Joining…" : "Registering…") : cta}
        </Button>
        {note && (
          <p
            className={cn(
              "text-caption",
              isFewSpots(state) ? "font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            {note}
          </p>
        )}
        {error && (
          <p className="text-caption text-destructive" role="alert">
            {error}
          </p>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Persistent live region: outcomes are announced even though the box below swaps. */}
      <p className="sr-only" aria-live="polite">
        {ownNotice?.tone === "success" ? ownNotice.text : ""}
      </p>
      {content}
      <StravaJoinSync event={event} registrations={registrations} />
    </div>
  );
}

/**
 * Under the Register box on events that link a Strava club event: what the
 * member's Strava join sync just changed, or (Strava linked, sync off) the
 * switch to turn it on. Nothing for guests or members without Strava.
 */
function StravaJoinSync({ event, registrations }: { event: RegisterTarget; registrations: EventRegistrations }) {
  const { strava, stravaNotice, stravaPending, enableStravaSync } = registrations;
  const notice = stravaNotice?.eventId === event.id ? stravaNotice : null;
  const offer = strava?.linked && !strava.enabled;
  if (!notice && !offer) return null;

  return (
    <div className="flex flex-col gap-2">
      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "text-caption",
            notice.tone === "error" ? "text-destructive" : "text-green-700 dark:text-green-500",
          )}
        >
          {notice.text}
        </p>
      )}
      {offer && (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-border p-3">
          <p className="text-caption text-muted-foreground">
            Joining on Strava? Turn on Strava sync and we&apos;ll add you here when you join a YRC event
            there, and take you off if you leave it.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="h-11 sm:h-8"
            disabled={stravaPending}
            onClick={() => enableStravaSync(event)}
          >
            {stravaPending ? "Turning on…" : "Turn on Strava sync"}
          </Button>
          <p className="text-caption text-muted-foreground">
            We only check your own joins. Organisers see you on the list.{" "}
            <Link href="/profile/settings#strava" className="underline underline-offset-4 hover:text-foreground">
              Settings
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}

interface EventRegisterProps {
  eventId: string;
  eventSlug: string;
  /** Named in the cancel confirmation. */
  eventTitle?: string;
  /** Server-rendered capacity + counts (no layout shift); refreshed on mount. */
  availability?: Availability | null;
  /** The event links a Strava club event (offer/run the member's Strava join sync). */
  stravaJoinable?: boolean;
  /**
   * Told whenever the signed-in member's confirmed spot is known/changes
   * (true = registered; a waitlist place is not a spot). Not called for guests.
   */
  onRegisteredChange?: (registered: boolean) => void;
}

/**
 * The event page's primary CTA for a one-off event. Register buttons
 * elsewhere (cards, home) can link to the page with ?register=1, so a guest
 * goes straight on to login and a member is registered.
 */
export function EventRegister({
  eventId,
  eventSlug,
  eventTitle,
  availability,
  stravaJoinable = false,
  onRegisteredChange,
}: EventRegisterProps) {
  const target = { id: eventId, slug: eventSlug };
  const registrations = useEventRegistrations(
    [target],
    availability ? { [eventId]: availability } : {},
    target,
    { stravaJoinable },
  );
  const registered =
    registrations.viewer === "member" ? registrations.mine[eventId]?.status === "confirmed" : null;
  useEffect(() => {
    if (registered !== null) onRegisteredChange?.(registered);
  }, [registered, onRegisteredChange]);
  return <RegisterPanel event={target} title={eventTitle} registrations={registrations} />;
}
