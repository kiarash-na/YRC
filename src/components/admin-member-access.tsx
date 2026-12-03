import { Ban, LockOpen } from "lucide-react";

import { AdminMemberConfirmButton } from "@/components/admin-member-confirm-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { setMemberBlocked } from "@/lib/actions/members-admin";

/**
 * Member page: block or unblock the member's sign-in (Supabase Auth ban).
 * Blocking keeps their account, points and bookings. Server component.
 */
export function AdminMemberAccess({
  profileId,
  memberName,
  blocked,
  blockedReason,
}: {
  profileId: string;
  memberName: string;
  blocked: boolean;
  /** When set, blocking is unavailable and this explains why. */
  blockedReason?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body font-semibold">Sign-in</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-md">
          <p className="text-body-small font-medium">{blocked ? "Blocked" : "Can sign in"}</p>
          <p className="text-caption text-muted-foreground">
            {blocked
              ? "They can't sign in with Strava or email. Their account, points and bookings are kept."
              : "Blocking stops them signing in. Nothing is deleted, and you can unblock them any time."}
          </p>
        </div>
        {blocked ? (
          <AdminMemberConfirmButton
            action={setMemberBlocked.bind(null, profileId, false)}
            label="Unblock"
            icon={<LockOpen aria-hidden="true" />}
            title={`Unblock ${memberName}?`}
            description="They can sign in again straight away."
            confirmLabel="Unblock"
          />
        ) : blockedReason ? (
          <p className="max-w-xs rounded-lg bg-muted px-3 py-2 text-caption">{blockedReason}</p>
        ) : (
          <AdminMemberConfirmButton
            action={setMemberBlocked.bind(null, profileId, true)}
            label="Block sign-in"
            icon={<Ban aria-hidden="true" />}
            title={`Block ${memberName}?`}
            description={
              <>
                They won&apos;t be able to sign in until you unblock them. A session that&apos;s already open
                ends when it next refreshes (within the hour). Their account, points and bookings stay as they
                are.
              </>
            }
            confirmLabel="Block sign-in"
            destructive
          />
        )}
      </CardContent>
    </Card>
  );
}
