import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Auth emails for a set of members (profile id = auth user id), read with
 * the service-role client. Emails live in auth.users, which the Data API
 * doesn't expose, so this pages through the Auth admin API (1000 per page)
 * and stops once every id is found.
 */
export async function getAuthEmails(
  admin: SupabaseClient,
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  const wanted = new Set(ids);
  const emails = new Map<string, string | null>();
  if (wanted.size === 0) return emails;

  const perPage = 1000;
  for (let page = 1; page <= 50 && emails.size < wanted.size; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      console.error("getAuthEmails failed:", error.message);
      break;
    }
    for (const user of data.users) {
      if (wanted.has(user.id)) emails.set(user.id, user.email ?? null);
    }
    if (data.users.length < perPage) break;
  }
  return emails;
}
