import { realEmail } from "@/lib/participants";

/*
 * Member self-service (/profile/settings): pure helpers for the Strava
 * sign-in email and profile fields, the "download my data" export and
 * account deletion.
 * Unit-tested in tests/member-account.test.ts; callers do the I/O.
 */

/** The placeholder auth email of a Strava sign-up (Strava returns no email). */
export function syntheticStravaEmail(athleteId: number): string {
  return `strava-${athleteId}@strava.yasrise.run`;
}

/**
 * Which auth email the Strava login mints its session for. A new member
 * (`existing` null) is created on the placeholder; an existing member signs in
 * on whatever email the account has now — a verified real address replaces
 * the placeholder, and minting a link for the old placeholder would sign up a
 * second, empty account. Null: the account has no email (can't sign in).
 */
export function stravaSessionEmail(
  athleteId: number,
  existing: { email?: string | null } | null,
): string | null {
  if (existing === null) return syntheticStravaEmail(athleteId);
  return existing.email?.trim() || null;
}

/** What a Strava athlete brings to a profile. */
export interface StravaProfileSource {
  firstname?: string | null;
  lastname?: string | null;
  profile?: string | null;
  profile_medium?: string | null;
  city?: string | null;
  country?: string | null;
}

/** The profile columns a Strava login or link writes. */
export interface StravaProfileFields {
  first_name: string;
  last_name: string;
  avatar_url: string | null;
  city: string | null;
  country: string | null;
}

function filled(value: string | null | undefined): string | null {
  return value?.trim() ? value : null;
}

/**
 * The profile fields to write when a member signs in with Strava or links
 * it. Strava only fills blanks: a name or place the member (settings) or an
 * admin (member page) set is kept. The photo follows Strava when it has one
 * — members can't upload one, and an old Strava photo URL stops working once
 * they change it there — unless `keepPhoto` (linking keeps the photo they
 * already have).
 */
export function stravaProfileFields(
  current: Partial<StravaProfileFields> | null,
  athlete: StravaProfileSource,
  { keepPhoto = false }: { keepPhoto?: boolean } = {},
): StravaProfileFields {
  const stravaPhoto = filled(athlete.profile) ?? filled(athlete.profile_medium);
  const currentPhoto = filled(current?.avatar_url);
  return {
    first_name: filled(current?.first_name) ?? filled(athlete.firstname) ?? "",
    last_name: filled(current?.last_name) ?? filled(athlete.lastname) ?? "",
    avatar_url: keepPhoto ? (currentPhoto ?? stravaPhoto) : (stravaPhoto ?? currentPhoto),
    city: filled(current?.city) ?? filled(athlete.city),
    country: filled(current?.country) ?? filled(athlete.country),
  };
}

export interface AdminSeatRow {
  email: string;
  strava_athlete_id: number | null;
}

/**
 * Whether a member holds an admin seat — linked Strava athlete or seat email
 * equal to their auth email. The broad rule on purpose (as in the admin
 * deleteMember): it decides who may NOT delete their account.
 */
export function holdsAdminSeat(
  seats: readonly AdminSeatRow[],
  member: { athleteId: number | null | undefined; email: string | null | undefined },
): boolean {
  const email = member.email?.trim().toLowerCase() || null;
  return seats.some(
    (seat) =>
      (member.athleteId != null && seat.strava_athlete_id === member.athleteId) ||
      (email !== null && seat.email.trim().toLowerCase() === email),
  );
}

const berlinDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" on the Berlin calendar (event days follow Berlin time). */
export function berlinToday(now: Date = new Date()): string {
  return berlinDate.format(now);
}

/** Supabase returns a to-one join as an object (typed loosely as an array). */
type Joined<T> = T | T[] | null | undefined;
function one<T>(value: Joined<T>): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

export interface RegistrationEventRow {
  /** Missing before migration 0014 — every registration was confirmed. */
  status?: string | null;
  events: Joined<{
    id: string;
    slug: string;
    is_past: boolean;
    event_date: string;
    end_date: string | null;
  }>;
}

/**
 * Events where the member holds a confirmed spot and that aren't over yet
 * (same rule as event_is_over() in 0014). After the account is gone, their
 * waitlists move up.
 */
export function upcomingConfirmedEvents(
  rows: readonly RegistrationEventRow[],
  today: string,
): { id: string; slug: string }[] {
  const events: { id: string; slug: string }[] = [];
  for (const row of rows) {
    const event = one(row.events);
    if (!event || (row.status ?? "confirmed") !== "confirmed") continue;
    if (event.is_past || today > (event.end_date ?? event.event_date)) continue;
    if (!events.some((e) => e.id === event.id)) events.push({ id: event.id, slug: event.slug });
  }
  return events;
}

// ---------------------------------------------------------------------------
// Download my data
// ---------------------------------------------------------------------------

interface ExportEventRef {
  title?: string | null;
  slug?: string | null;
  event_date?: string | null;
}

export interface MemberExportInput {
  user: {
    id: string;
    email?: string | null;
    created_at?: string | null;
    last_sign_in_at?: string | null;
  };
  profile: {
    first_name?: string | null;
    last_name?: string | null;
    city?: string | null;
    country?: string | null;
    avatar_url?: string | null;
    strava_athlete_id?: number | null;
    leaderboard_opt_out?: boolean | null;
    created_at?: string | null;
    updated_at?: string | null;
  } | null;
  registrations: readonly {
    status?: string | null;
    created_at: string;
    promoted_at?: string | null;
    via_strava?: boolean | null;
    events?: Joined<ExportEventRef>;
  }[];
  attendance: readonly {
    checked_in_at: string;
    checked_in_by?: string | null;
    events?: Joined<ExportEventRef>;
  }[];
  scores: readonly {
    action_key: string;
    points: number;
    note?: string | null;
    created_at: string;
    events?: Joined<ExportEventRef>;
    score_actions?: Joined<{ description?: string | null }>;
  }[];
  /** The member's newsletter_subscribers row (looked up by their real email). */
  newsletter: { email: string; source?: string | null; created_at?: string | null } | null;
  /** Their strava_join_sync row (0021), and the Strava joins it has seen. */
  stravaJoinSync?: { enabled_at: string; checked_at?: string | null } | null;
  stravaJoinsSeen?: readonly { seen_at: string; events?: Joined<ExportEventRef> }[];
}

function eventRef(value: Joined<ExportEventRef>) {
  const event = one(value);
  return event ? { title: event.title ?? null, slug: event.slug ?? null, date: event.event_date ?? null } : null;
}

const byTime = <T>(time: (row: T) => string) => (a: T, b: T) => time(a).localeCompare(time(b));

/**
 * The JSON a member downloads: everything Yas Rise stores about them, in
 * plain words. Only whitelisted fields — never Strava tokens, never the ids
 * of the admins who acted on their records, never placeholder emails.
 */
export function buildMemberExport(input: MemberExportInput, exportedAt: Date = new Date()) {
  const { user, profile } = input;
  const email = realEmail(user.email);
  const entries = [...input.scores].sort(byTime((s) => s.created_at));

  return {
    about:
      "Your personal data held by Yas Rise (yasrise.run), exported at your request. " +
      "Questions or corrections: see yasrise.run/terms#privacy.",
    exported_at: exportedAt.toISOString(),
    account: {
      id: user.id,
      email,
      created_at: user.created_at ?? null,
      last_sign_in_at: user.last_sign_in_at ?? null,
      strava_athlete_id: profile?.strava_athlete_id ?? null,
    },
    profile: profile
      ? {
          first_name: profile.first_name ?? "",
          last_name: profile.last_name ?? "",
          city: profile.city ?? null,
          country: profile.country ?? null,
          photo_url: profile.avatar_url ?? null,
          shown_on_leaderboard: !profile.leaderboard_opt_out,
          created_at: profile.created_at ?? null,
          updated_at: profile.updated_at ?? null,
        }
      : null,
    event_registrations: [...input.registrations]
      .sort(byTime((r) => r.created_at))
      .map((r) => ({
        event: eventRef(r.events),
        status: r.status === "waitlisted" ? "waitlisted" : "confirmed",
        registered_at: r.created_at,
        confirmed_from_waitlist_at: r.promoted_at ?? null,
        from_a_strava_join: Boolean(r.via_strava),
      })),
    event_check_ins: [...input.attendance]
      .sort(byTime((a) => a.checked_in_at))
      .map((a) => ({
        event: eventRef(a.events),
        checked_in_at: a.checked_in_at,
        method: a.checked_in_by ? "checked in by an organiser" : "QR code",
      })),
    points: {
      total: entries.reduce((sum, s) => sum + (Number.isFinite(s.points) ? s.points : 0), 0),
      entries: entries.map((s) => ({
        date: s.created_at,
        points: s.points,
        action: s.action_key,
        description: one(s.score_actions)?.description ?? null,
        note: s.note ?? null,
        event: eventRef(s.events),
      })),
    },
    newsletter: input.newsletter
      ? {
          subscribed: true,
          email: input.newsletter.email,
          since: input.newsletter.created_at ?? null,
          source: input.newsletter.source ?? null,
        }
      : { subscribed: false },
    strava_join_sync: input.stravaJoinSync
      ? {
          on: true,
          since: input.stravaJoinSync.enabled_at,
          last_checked: input.stravaJoinSync.checked_at ?? null,
          joins_seen: [...(input.stravaJoinsSeen ?? [])]
            .sort(byTime((j) => j.seen_at))
            .map((j) => ({ event: eventRef(j.events), seen_at: j.seen_at })),
        }
      : { on: false },
    not_included: [
      "Strava access tokens: kept only so your Strava connection works, never shared, deleted with your account.",
    ],
  };
}

export type MemberExport = ReturnType<typeof buildMemberExport>;

/** "yas-rise-data-2026-12-03.json" (Berlin date). */
export function exportFileName(now: Date = new Date()): string {
  return `yas-rise-data-${berlinToday(now)}.json`;
}
