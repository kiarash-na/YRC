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
import { listEvents } from "@/db/events";
import { getLogin, getProfile, memberAttendance, memberPoints, memberRegistrations, namesOf, seats } from "@/db/members";
import { totalPoints } from "@/db/points";
import { participantCounts } from "@/db/registrations";
import { requireAdmin } from "@/lib/admin";
import { setMemberLeaderboardHidden, updateMember } from "@/lib/actions/members-admin";
import { holdsAdminSeat } from "@/lib/member-account";
import {
  berlinToday,
  buildMemberBookings,
  formatBerlinDate,
  isBlocked,
  isEventOver,
  memberLocation,
  UUID_RE,
} from "@/lib/members";
import { displayName, initialsOf, realEmail } from "@/lib/participants";
import { ledgerEntryView } from "@/lib/points-ledger";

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

  const [profile, login, score, ledger, registrationRows, attendanceRows, seatRows, openEvents] = await Promise.all([
    getProfile(admin, id),
    getLogin(admin, id),
    totalPoints(admin, id),
    memberPoints(admin, id, LEDGER_LIMIT),
    memberRegistrations(admin, id),
    memberAttendance(admin, id),
    seats(admin),
    listEvents({ past: false, limit: 200 }),
  ]);

  if (!profile) notFound();

  const booked = new Set(registrationRows.map((r) => r.event_id));
  const upcomingEvents = openEvents.filter((event) => !isEventOver(event, today));
  const bookable = upcomingEvents.filter((event) => !booked.has(event.id));

  // Second round: free spots, and the names of admins who adjusted points /
  // booked / checked the member in.
  const adminIds = [
    ...ledger.map((e) => e.created_by),
    ...registrationRows.map((r) => r.added_by),
    ...attendanceRows.map((a) => a.checked_in_by),
  ].filter((v): v is string => Boolean(v));
  const limited = bookable.filter((event) => event.capacity != null).map((event) => event.id);
  const [counts, adminProfiles] = await Promise.all([
    limited.length ? participantCounts(admin, limited) : [],
    adminIds.length ? namesOf(admin, adminIds) : new Map<string, never>(),
  ]);

  const { upcoming, past } = buildMemberBookings(registrationRows, attendanceRows, today);
  const fullEvents = new Set(
    counts.filter((c) => c.capacity != null && c.registered >= c.capacity).map((c) => c.event_id),
  );
  const registerable: RegisterableEvent[] = bookable.map((event) => ({
    id: event.id,
    title: event.title,
    event_date: event.event_date,
    full: fullEvents.has(event.id),
  }));
  const adminNames = new Map([...adminProfiles].map(([adminId, person]) => [adminId, displayName(person)]));
  const ledgerEntries = ledger.map((entry) => ledgerEntryView(entry, adminNames));

  const email = login?.email ?? null;
  const shownEmail = realEmail(email);
  const name = `${profile.first_name} ${profile.last_name}`.trim();
  const memberName = displayName(profile);
  const blocked = isBlocked(login?.banned_until);

  const isAdmin = holdsAdminSeat(seatRows, { athleteId: profile.strava_athlete_id, email });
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
    ["Last sign-in", login?.last_sign_in_at ? formatBerlinDate(login.last_sign_in_at) : "—"],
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
          <p className="text-h2 font-bold text-yrc-accent">{score}</p>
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

      <AdminMemberPoints profileId={profile.id} total={score} entries={ledgerEntries} />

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
