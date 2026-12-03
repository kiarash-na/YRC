import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { AdminEventForm } from "@/components/admin-event-form";
import { AdminEventParticipants } from "@/components/admin-event-participants";
import { CheckinQr } from "@/components/checkin-qr";
import { DeleteEventButton } from "@/components/delete-event-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createCheckinToken, duplicateEvent, setCheckinTokenActive, updateEvent } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/admin";
import { getAuthEmails } from "@/lib/admin-users";
import { buildParticipants, type AttendanceInput, type RegistrationInput } from "@/lib/participants";

export default async function AdminEventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { admin } = await requireAdmin();

  const [{ data: event }, { data: tokens }, { data: registrations }, { data: attendance }] = await Promise.all([
    admin.from("events").select("*").eq("id", id).maybeSingle(),
    admin
      .from("event_checkin_tokens")
      .select("id, token, is_active, created_at")
      .eq("event_id", id)
      .order("created_at", { ascending: false }),
    admin
      .from("event_registrations")
      .select("profile_id, created_at, profiles(id, first_name, last_name, avatar_url)")
      .eq("event_id", id)
      .order("created_at", { ascending: true }),
    admin
      .from("event_attendance")
      .select("profile_id, checked_in_at, profiles(id, first_name, last_name, avatar_url)")
      .eq("event_id", id)
      .order("checked_in_at", { ascending: true }),
  ]);

  if (!event) notFound();

  const registrationRows = (registrations ?? []) as RegistrationInput[];
  const attendanceRows = (attendance ?? []) as AttendanceInput[];
  const emails = await getAuthEmails(
    admin,
    [...new Set([...registrationRows, ...attendanceRows].map((r) => r.profile_id))],
  );
  const participants = buildParticipants(registrationRows, attendanceRows, emails);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/admin/events"
          className="flex w-fit items-center gap-1 text-caption text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-4" />
          Back to events
        </Link>
        <div className="flex items-center gap-2">
          <ActionForm action={duplicateEvent.bind(null, event.id)}>
            <SubmitButton variant="outline" size="sm">
              Duplicate
            </SubmitButton>
          </ActionForm>
          <DeleteEventButton eventId={event.id} title={event.title} />
        </div>
      </div>

      <AdminEventParticipants participants={participants} isPast={event.is_past} />

      <Card>
        <CardHeader className="flex-row items-center justify-between">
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
                  <CheckinQr token={token.token} slug={event.slug} />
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

      <Card>
        <CardHeader>
          <CardTitle className="text-h3">{event.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <AdminEventForm action={updateEvent.bind(null, event.id)} event={event} />
        </CardContent>
      </Card>

    </div>
  );
}
