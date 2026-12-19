import { ArrowUpRight, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { AdminMemberAccess } from "@/components/admin-member-access";
import { AdminMemberBookings, type RegisterableEvent } from "@/components/admin-member-bookings";
import { AdminMemberDangerZone } from "@/components/admin-member-danger-zone";
import { AdminMemberPoints, LEDGER_LIMIT } from "@/components/admin-member-points";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/admin";
import { setMemberLeaderboardHidden, updateMember } from "@/lib/actions/members-admin";
import {
  berlinToday,
  buildMemberBookings,
  formatBerlinDate,
  isBlocked,
  isEventOver,
  memberLocation,
  UUID_RE,
  waitlistPositions,
  type BookingAttendanceInput,
  type BookingRegistrationInput,
  type WaitlistRow,
} from "@/lib/members";
import { displayName, initialsOf, realEmail } from "@/lib/participants";
import { ledgerEntryView, type LedgerEntryInput } from "@/lib/points-ledger";

const EVENT_FIELDS = "id, title, slug, event_date, end_date, is_past";

export default async function AdminMemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Profile ids are auth uuids; anything else is simply not a member.
  if (!UUID_RE.test(id)) notFound();

  const { admin, user } = await requireAdmin();
  const today = berlinToday();

  const [
    { data: profile },
    { data: authData },
    { data: score },
    { data: ledger },
    { data: registrations },
    { data: attendance },
    { data: seats },
    { data: openEvents },
  ] = await Promise.all([
    admin.from("profiles").select("*").eq("id", id).maybeSingle(),
    admin.auth.admin.getUserById(id),
    admin.from("profile_scores").select("total_points").eq("profile_id", id).maybeSingle(),
    admin
      .from("score_entries")
      .select("id, action_key, points, note, created_by, created_at, events(title, slug)")
      .eq("profile_id", id)
      .order("created_at", { ascending: false })
      .limit(LEDGER_LIMIT),
    admin
      .from("event_registrations")
      .select(`event_id, status, created_at, added_by, via_strava, events(${EVENT_FIELDS})`)
      .eq("profile_id", id),
    admin
      .from("event_attendance")
      .select(`event_id, checked_in_at, checked_in_by, events(${EVENT_FIELDS})`)
      .eq("profile_id", id),
    admin.from("admins").select("email, strava_athlete_id"),
    admin
      .from("events")
      .select("id, title, event_date, end_date, is_past, capacity")
      .eq("is_past", false)
      .order("event_date", { ascending: true })
      .limit(200),
  ]);

  if (!profile) notFound();

  const registrationRows = (registrations ?? []) as BookingRegistrationInput[];
  const attendanceRows = (attendance ?? []) as BookingAttendanceInput[];
  const booked = new Set(registrationRows.map((r) => r.event_id));
  const upcomingEvents = (openEvents ?? []).filter((event) => !isEventOver(event, today));
  const bookable = upcomingEvents.filter((event) => !booked.has(event.id));
  const waitlistedEventIds = registrationRows.filter((r) => r.status === "waitlisted").map((r) => r.event_id);

  // Second round: waitlist positions, free spots, and the names of admins
  // who adjusted points / booked / checked the member in.
  const adminIds = [
    ...new Set(
      [
        ...(ledger ?? []).map((e) => e.created_by as string | null),
        ...registrationRows.map((r) => r.added_by ?? null),
        ...attendanceRows.map((a) => a.checked_in_by ?? null),
      ].filter((v): v is string => Boolean(v)),
    ),
  ];
  const [{ data: waitlist }, { data: counts }, { data: adminProfiles }] = await Promise.all([
    waitlistedEventIds.length
      ? admin
          .from("event_registrations")
          .select("id, event_id, profile_id, created_at")
          .in("event_id", waitlistedEventIds)
          .eq("status", "waitlisted")
      : Promise.resolve({ data: [] as WaitlistRow[] }),
    bookable.some((event) => event.capacity != null)
      ? admin
          .from("event_participant_counts")
          .select("event_id, capacity, registered")
          .in(
            "event_id",
            bookable.filter((event) => event.capacity != null).map((event) => event.id),
          )
      : Promise.resolve({ data: [] as { event_id: string; capacity: number | null; registered: number }[] }),
    adminIds.length
      ? admin.from("profiles").select("id, first_name, last_name").in("id", adminIds)
      : Promise.resolve({ data: [] as { id: string; first_name: string; last_name: string }[] }),
  ]);

  const { upcoming, past } = buildMemberBookings(
    registrationRows,
    attendanceRows,
    waitlistPositions((waitlist ?? []) as WaitlistRow[], id),
    today,
  );
  const fullEvents = new Set(
    (counts ?? [])
      .filter((c) => c.capacity != null && c.registered >= c.capacity)
      .map((c) => c.event_id),
  );
  const registerable: RegisterableEvent[] = bookable.map((event) => ({
    id: event.id,
    title: event.title,
    event_date: event.event_date,
    full: fullEvents.has(event.id),
  }));
  const adminNames = new Map((adminProfiles ?? []).map((p) => [p.id, displayName(p)]));
  const ledgerEntries = ((ledger ?? []) as LedgerEntryInput[]).map((entry) => ledgerEntryView(entry, adminNames));

  const authUser = authData?.user ?? null;
  const email = authUser?.email ?? null;
  const shownEmail = realEmail(email);
  const name = `${profile.first_name} ${profile.last_name}`.trim();
  const memberName = displayName(profile);
  const blocked = isBlocked(authUser?.banned_until);

  const isAdmin = (seats ?? []).some(
    (s) =>
      (profile.strava_athlete_id != null && s.strava_athlete_id === profile.strava_athlete_id) ||
      (email != null && s.email.toLowerCase() === email.toLowerCase()),
  );
  const isSelf = user.id === id;
  const cantBlockReason = isSelf
    ? "This is your own account, so it can't be blocked."
    : isAdmin
      ? "Admin seat holders can't be blocked. Remove the seat under Admins first."
      : undefined;

  const facts: [string, React.ReactNode][] = [
    ["Email", shownEmail ?? <span className="text-muted-foreground">None (Strava sign-in)</span>],
    [
      "Strava",
      profile.strava_athlete_id ? (
        <a
          href={`https://www.strava.com/athletes/${profile.strava_athlete_id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 underline-offset-4 hover:underline"
        >
          Athlete {profile.strava_athlete_id}
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
      ) : (
        <span className="text-muted-foreground">Not linked</span>
      ),
    ],
    ["Joined", formatBerlinDate(profile.created_at)],
    ["Last sign-in", authUser?.last_sign_in_at ? formatBerlinDate(authUser.last_sign_in_at) : "—"],
    ["Member ID", <code key="id" className="text-caption break-all">{profile.id}</code>],
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link
        href="/admin/members"
        className="flex w-fit items-center gap-1 text-caption text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back to members
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-center gap-4">
        <Avatar className="size-16">
          {profile.avatar_url && <AvatarImage src={profile.avatar_url} alt="" />}
          <AvatarFallback>{initialsOf(profile)}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-h2 break-words">{memberName}</h1>
          <p className="text-caption text-muted-foreground">{memberLocation(profile) || "No location"}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {isAdmin && <Badge>Admin</Badge>}
            {isSelf && <Badge variant="secondary">You</Badge>}
            {blocked && <Badge variant="destructive">Blocked</Badge>}
            {profile.leaderboard_opt_out && <Badge variant="outline">Hidden from leaderboard</Badge>}
          </div>
        </div>
        <div className="text-right">
          <p className="text-h2 font-bold text-yrc-accent">{score?.total_points ?? 0}</p>
          <p className="text-caption text-muted-foreground">points</p>
        </div>
      </div>

      {/* Account facts */}
      <Card>
        <CardHeader>
          <CardTitle className="text-body font-semibold">Account</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[8rem_1fr]">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-caption text-muted-foreground sm:pt-0.5">{label}</dt>
                <dd className="-mt-2 text-body-small sm:mt-0">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <AdminMemberBookings
        profileId={profile.id}
        memberName={memberName}
        upcoming={upcoming}
        past={past}
        events={registerable}
      />

      <AdminMemberPoints profileId={profile.id} total={score?.total_points ?? 0} entries={ledgerEntries} />

      {/* Edit profile */}
      <Card>
        <CardHeader>
          <CardTitle className="text-body font-semibold">Profile</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <ActionForm action={updateMember.bind(null, profile.id)} className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["first_name", "First name", profile.first_name],
                ["last_name", "Last name", profile.last_name],
                ["city", "City", profile.city ?? ""],
                ["country", "Country", profile.country ?? ""],
              ] as const
            ).map(([field, label, value]) => (
              <label key={field} className="flex flex-col gap-1.5 text-caption font-medium">
                {label}
                <Input name={field} defaultValue={value} maxLength={100} className="h-10" />
              </label>
            ))}
            <div className="sm:col-span-2">
              <SubmitButton size="sm">Save profile</SubmitButton>
            </div>
          </ActionForm>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            <div>
              <p className="text-body-small font-medium">Public leaderboard</p>
              <p className="text-caption text-muted-foreground">
                {profile.leaderboard_opt_out
                  ? "Hidden: their points still count, but they don't appear on the boards."
                  : "Visible on the home and community leaderboards."}
              </p>
            </div>
            <ActionForm
              action={setMemberLeaderboardHidden.bind(null, profile.id, !profile.leaderboard_opt_out)}
            >
              <SubmitButton variant="outline" size="sm">
                {profile.leaderboard_opt_out ? "Show on leaderboard" : "Hide from leaderboard"}
              </SubmitButton>
            </ActionForm>
          </div>
        </CardContent>
      </Card>

      <AdminMemberAccess
        profileId={profile.id}
        memberName={memberName}
        blocked={blocked}
        blockedReason={cantBlockReason}
      />

      <AdminMemberDangerZone
        profileId={profile.id}
        confirmText={name || "DELETE"}
        blockedReason={
          isSelf
            ? "This is your own account. It can't be deleted from here."
            : isAdmin
              ? "This member holds an admin seat. Remove the seat under Admins before deleting them."
              : undefined
        }
      />
    </div>
  );
}
