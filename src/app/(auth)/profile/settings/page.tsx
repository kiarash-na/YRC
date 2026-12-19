import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ProfileContactEmail } from "@/components/profile-contact-email";
import { ProfileDangerZone } from "@/components/profile-danger-zone";
import { ProfileSettingsForm } from "@/components/profile-settings-form";
import { ProfileStravaJoinSync } from "@/components/profile-strava-join-sync";
import { type AdminSeatRow, holdsAdminSeat } from "@/lib/member-account";
import { realEmail } from "@/lib/participants";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Profile Settings — YRC",
};

/** Outcomes of /profile/email/verify (`?email=verified` / `?email_error=…`). */
const EMAIL_NOTICES: Record<string, { ok: boolean; text: string }> = {
  verified: {
    ok: true,
    text: "Email confirmed. Event updates go there now, and you can sign in with it too.",
  },
  invalid: { ok: false, text: "That confirmation link isn't valid. Ask for a new one below." },
  expired: { ok: false, text: "That confirmation link has expired. Ask for a new one below." },
  wrong_user: {
    ok: false,
    text: "That link was sent for a different Yas Rise account. Sign in with that account to use it, or ask for a new link here.",
  },
  already_set: { ok: false, text: "Your account already has an email address." },
  taken: {
    ok: false,
    text: "That address already belongs to another Yas Rise account. Sign in with it by email instead, or contact us if you need the accounts merged.",
  },
  failed: { ok: false, text: "Couldn't confirm your email. Try the link again in a minute." },
};

export default async function ProfileSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ linked?: string; error?: string; email?: string; email_error?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/profile/settings");

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "first_name, last_name, city, country, avatar_url, strava_athlete_id, leaderboard_opt_out",
    )
    .eq("id", user.id)
    .single();

  if (!profile) redirect("/login?error=profile");

  const { linked, error, email: emailStatus, email_error: emailError } = await searchParams;
  const contactEmail = realEmail(user.email);
  const emailNotice = emailError
    ? (EMAIL_NOTICES[emailError] ?? EMAIL_NOTICES.failed)
    : emailStatus === "verified"
      ? EMAIL_NOTICES.verified
      : null;

  // The Strava join sync (0021): needs a Strava link with a stored token.
  const { data: stravaSync } = profile.strava_athlete_id
    ? await supabase.rpc("get_my_strava_join_sync")
    : { data: null };
  const sync = (stravaSync ?? null) as {
    linked?: boolean;
    enabled?: boolean;
    checked_at?: string | null;
    error?: string | null;
  } | null;

  // Seat holders can't delete their account here (the action re-checks).
  const { data: seats } = await createAdminClient().from("admins").select("email, strava_athlete_id");
  const holdsSeat = holdsAdminSeat((seats ?? []) as AdminSeatRow[], {
    athleteId: profile.strava_athlete_id,
    email: user.email,
  });

  return (
    <div className="flex w-full max-w-lg flex-col gap-6">
      <Link
        href="/profile"
        className="mb-4 flex w-fit items-center gap-1 text-caption text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back to profile
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="text-h3">Profile settings</CardTitle>
          <CardDescription>
            How you appear in YRC. Your photo and login come from Strava.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileSettingsForm profile={profile} />
        </CardContent>
      </Card>

      <Card id="email" className="scroll-mt-6">
        <CardHeader>
          <CardTitle className="text-h3">Email for event updates</CardTitle>
          <CardDescription>
            Where we send registration confirmations, reminders and waitlist news.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {emailNotice && (
            <p
              role={emailNotice.ok ? "status" : "alert"}
              className={
                emailNotice.ok ? "text-caption text-green-600" : "text-caption text-destructive"
              }
            >
              {emailNotice.text}
            </p>
          )}
          <ProfileContactEmail email={contactEmail} />
        </CardContent>
      </Card>

      <Card id="strava" className="scroll-mt-6">
        <CardHeader>
          <CardTitle className="text-h3">Strava connection</CardTitle>
          <CardDescription>
            Link Strava to log in with one tap; your name and photo then come
            from Strava. Linking also earns a point.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {linked === "strava" && (
            <p className="text-caption text-green-600">
              Strava connected — you can now also log in with the Strava button.
            </p>
          )}
          {error === "strava_taken" && (
            <p className="text-caption text-destructive">
              That Strava account is already linked to a different YRC member.
              Contact an admin if you think this is wrong.
            </p>
          )}
          {error === "link_failed" && (
            <p className="text-caption text-destructive">
              Couldn&apos;t link Strava. Please try again.
            </p>
          )}
          {profile.strava_athlete_id ? (
            <>
              <p className="text-body-small">
                Connected as athlete{" "}
                <span className="font-mono font-medium">{profile.strava_athlete_id}</span>
              </p>
              {sync?.linked || sync?.enabled ? (
                <ProfileStravaJoinSync
                  enabled={Boolean(sync.enabled)}
                  checkedAt={sync.checked_at ?? null}
                  error={sync.error ?? null}
                />
              ) : null}
            </>
          ) : (
            <Button
              variant="outline"
              className="w-fit"
              render={<a href="/auth/strava?mode=link&next=/profile/settings" />}
              nativeButton={false}
            >
              Connect Strava
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-h3">Your data</CardTitle>
          <CardDescription>
            Download a copy of everything Yas Rise stores about you: profile,
            event registrations, check-ins, points and newsletter status.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="outline"
            className="h-11 gap-1.5 sm:h-9"
            render={<a href="/profile/export" download />}
            nativeButton={false}
          >
            <Download aria-hidden="true" />
            Download my data
          </Button>
          <Link
            href="/terms#privacy"
            className="inline-flex min-h-11 items-center text-caption text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground sm:min-h-0"
          >
            Privacy
          </Link>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-h3 text-destructive">Delete my account</CardTitle>
          <CardDescription>
            Permanently removes your account, profile, points, event
            registrations and check-ins. Your spots on upcoming events go to
            the waitlist, Strava is disconnected and you leave the newsletter.
            This can&apos;t be undone, so download your data first if you want
            a copy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileDangerZone
            blockedReason={
              holdsSeat
                ? "You hold an admin seat, so this account can't be deleted here. Hand the seat over under Admin → Admins first."
                : undefined
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
