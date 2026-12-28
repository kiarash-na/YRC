import type { NextRequest } from "next/server";

import { memberList } from "@/db/members";
import { orElse } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { csvHeaders, toCsv } from "@/lib/csv";
import { berlinToday, MEMBER_CSV_HEADER, memberCsvRow, parseMembersQuery, selectMembers } from "@/lib/members";

/**
 * GET /admin/members/members.csv?q=&filter=&sort= — every member matching
 * the list's search and filter (all pages), as a spreadsheet-safe CSV.
 * Admins only (404 for everyone else; requireAdmin()).
 */
export async function GET(request: NextRequest) {
  const { admin } = await requireAdmin();
  const query = parseMembersQuery(request.nextUrl.searchParams);

  const all = await orElse(memberList(admin), null, "members CSV export");
  if (!all) {
    return new Response("Couldn't export the members. Try again in a minute.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const now = new Date();
  const csv = toCsv(
    MEMBER_CSV_HEADER,
    selectMembers(all, query, now).map((row) => memberCsvRow(row, now)),
  );
  const suffix = query.filter === "all" ? "" : `-${query.filter}`;
  return new Response(csv, { headers: csvHeaders(`yrc-members${suffix}-${berlinToday(now)}.csv`) });
}
