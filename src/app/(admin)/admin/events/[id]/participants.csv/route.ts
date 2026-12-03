import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/admin";
import { csvHeaders, toCsv } from "@/lib/csv";
import { PARTICIPANT_CSV_HEADER, participantCsvRows } from "@/lib/participants";

import { loadEventParticipants } from "../participants-data";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /admin/events/<id>/participants.csv — the event's participants as a
 * spreadsheet (admins only; real emails only, formula-safe cells).
 */
export async function GET(_request: Request, ctx: RouteContext<"/admin/events/[id]/participants.csv">) {
  const { admin } = await requireAdmin();
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) notFound();

  const { data: event } = await admin.from("events").select("id, slug").eq("id", id).maybeSingle();
  if (!event) notFound();

  const { participants, failed } = await loadEventParticipants(admin, event.id);
  if (failed) {
    return new Response("Couldn't load the participants. Try again in a minute.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  return new Response(toCsv(PARTICIPANT_CSV_HEADER, participantCsvRows(participants)), {
    headers: csvHeaders(`participants-${event.slug}.csv`),
  });
}
