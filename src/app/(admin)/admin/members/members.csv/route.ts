import type { NextRequest } from "next/server";

import { requireAdmin } from "@/lib/admin";
import { csvHeaders, toCsv } from "@/lib/csv";
import { berlinToday, MEMBER_CSV_HEADER, memberCsvRow, parseMembersQuery, type MemberRow } from "@/lib/members";

import { fetchMembers } from "../members-query";

/** PostgREST returns at most 1000 rows per request on Supabase. */
const CHUNK = 1000;
const MAX_ROWS = 50_000;

/**
 * GET /admin/members/members.csv?q=&filter=&sort= — every member matching
 * the list's search and filter (all pages), as a spreadsheet-safe CSV.
 * Admins only (404 for everyone else; requireAdmin()).
 */
export async function GET(request: NextRequest) {
  const { admin } = await requireAdmin();
  const query = parseMembersQuery(request.nextUrl.searchParams);

  const rows: MemberRow[] = [];
  for (let from = 0; from < MAX_ROWS; from += CHUNK) {
    const { rows: chunk, error } = await fetchMembers(admin, query, { from, to: from + CHUNK - 1 });
    if (error) {
      if (error.code === "PGRST103") break; // past the last row
      console.error("members CSV export failed:", error.code, error.message);
      return new Response("Couldn't export the members. Try again in a minute.", {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    rows.push(...chunk);
    if (chunk.length < CHUNK) break;
  }

  const now = new Date();
  const csv = toCsv(
    MEMBER_CSV_HEADER,
    rows.map((row) => memberCsvRow(row, now)),
  );
  const suffix = query.filter === "all" ? "" : `-${query.filter}`;
  return new Response(csv, { headers: csvHeaders(`yrc-members${suffix}-${berlinToday(now)}.csv`) });
}
