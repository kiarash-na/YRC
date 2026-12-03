import "server-only";

import type { requireAdmin } from "@/lib/admin";
import {
  memberFilterConditions,
  memberSearchOr,
  memberSearchWords,
  memberSortOrder,
  type MemberRow,
  type MembersQuery,
} from "@/lib/members";

type Admin = Awaited<ReturnType<typeof requireAdmin>>["admin"];

/**
 * The members list query: the admin_members() RPC (migration 0014, service
 * role only) with search, filter and sort applied by PostgREST, limited to
 * rows `from`–`to` (inclusive). Shared by the list page and its CSV export.
 */
export async function fetchMembers(
  admin: Admin,
  query: Pick<MembersQuery, "q" | "filter" | "sort">,
  { from, to }: { from: number; to: number },
  { count = false }: { count?: boolean } = {},
): Promise<{ rows: MemberRow[]; count: number | null; error: { code?: string; message: string } | null }> {
  let builder = admin.rpc("admin_members", {}, count ? { count: "exact" } : undefined);

  for (const or of memberSearchOr(memberSearchWords(query.q))) builder = builder.or(or);

  for (const condition of memberFilterConditions(query.filter)) {
    switch (condition.op) {
      case "is_null":
        builder = builder.is(condition.column, null);
        break;
      case "not_null":
        builder = builder.not(condition.column, "is", null);
        break;
      case "eq":
        builder = builder.eq(condition.column, condition.value);
        break;
      case "gt":
        builder = builder.gt(condition.column, condition.value);
        break;
    }
  }

  for (const order of memberSortOrder(query.sort)) {
    builder = builder.order(order.column, {
      ascending: order.ascending,
      ...(order.nullsFirst === undefined ? {} : { nullsFirst: order.nullsFirst }),
    });
  }

  const { data, count: total, error } = await builder.range(from, to);
  return { rows: (data ?? []) as MemberRow[], count: total ?? null, error };
}
