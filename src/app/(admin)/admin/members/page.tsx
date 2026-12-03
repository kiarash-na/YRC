import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AdminMemberSortSelect } from "@/components/admin-member-sort-select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/admin";
import {
  formatBerlinDate,
  isBlocked,
  MEMBER_FILTERS,
  MEMBER_SORTS,
  memberLocation,
  MEMBERS_PER_PAGE,
  membersHref,
  pageRange,
  parseMembersQuery,
  type MemberRow,
} from "@/lib/members";
import { displayName, initialsOf } from "@/lib/participants";
import { cn } from "@/lib/utils";

import { fetchMembers } from "./members-query";

const selectClass =
  "h-11 rounded-lg border border-input bg-background px-2.5 text-body-small outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10";

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { admin } = await requireAdmin();
  const query = parseMembersQuery(await searchParams);
  const now = new Date();

  const { rows, count, error } = await fetchMembers(admin, query, pageRange(query.page), { count: true });
  // PGRST103: the page is past the last row (an old link after deletions, or
  // a hand-edited URL). Go to the last page that has rows (page 1 never
  // raises it, so this can't loop).
  if (error?.code === "PGRST103") {
    const { count: all } = await fetchMembers(admin, query, { from: 0, to: 0 }, { count: true });
    redirect(membersHref(query, { page: Math.max(1, Math.ceil((all ?? 0) / MEMBERS_PER_PAGE)) }));
  }
  if (error) console.error("admin members list failed:", error.code, error.message);
  // Exactly one page past the end (offset == total) doesn't raise PGRST103:
  // it answers with no rows and the full count.
  if (!error && rows.length === 0 && query.page > 1 && (count ?? 0) > 0) {
    redirect(membersHref(query, { page: Math.max(1, Math.ceil((count ?? 0) / MEMBERS_PER_PAGE)) }));
  }

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / MEMBERS_PER_PAGE));
  const { from } = pageRange(query.page);
  const narrowed = Boolean(query.q) || query.filter !== "all";
  const csvHref = membersHref(query, { page: 1 }, "/admin/members/members.csv");

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-h2">Members</h1>
          <p className="text-caption text-muted-foreground">
            {error
              ? "Couldn't load the members list."
              : `${total} ${narrowed ? "matching" : total === 1 ? "member" : "members"}. Open a member to see their bookings and points, or to edit, block or delete them.`}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-11 gap-1.5 sm:h-9"
          render={<a href={csvHref} download />}
          nativeButton={false}
        >
          <Download aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        <form role="search" action="/admin/members" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1.5">
            <label htmlFor="member-search" className="text-caption font-medium">
              Search
            </label>
            <Input
              id="member-search"
              name="q"
              type="search"
              defaultValue={query.q}
              maxLength={60}
              placeholder="Name, email or city"
              className="h-11 bg-background sm:h-10"
            />
          </div>
          {query.filter !== "all" && <input type="hidden" name="filter" value={query.filter} />}
          <div className="flex gap-3">
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor="member-sort" className="text-caption font-medium">
                Sort by
              </label>
              <AdminMemberSortSelect id="member-sort" name="sort" defaultValue={query.sort} className={selectClass}>
                {MEMBER_SORTS.map((sort) => (
                  <option key={sort.value} value={sort.value}>
                    {sort.label}
                  </option>
                ))}
              </AdminMemberSortSelect>
            </div>
            <Button type="submit" variant="outline" className="h-11 gap-1.5 self-end sm:h-10 bg-background px-3">
              <Search aria-hidden="true" />
              Search
            </Button>
          </div>
        </form>

        <nav aria-label="Filter members" className="flex flex-wrap gap-2">
          {MEMBER_FILTERS.map((filter) => {
            const active = query.filter === filter.value;
            return (
              <Link
                key={filter.value}
                href={membersHref(query, { filter: filter.value, page: 1 })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-3.5 text-caption font-medium transition-colors sm:min-h-8",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {filter.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent>
            <p className="text-caption text-muted-foreground">
              {error
                ? "Something went wrong loading the members. Try again in a minute."
                : narrowed
                  ? "No members match. Try another search or filter."
                  : "No members yet. They appear here after their first login."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop: table */}
          <Card className="hidden py-0 lg:block">
            <table className="w-full text-left text-body-small">
              <caption className="sr-only">Members</caption>
              <thead className="border-b border-border bg-muted/40 text-caption text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Member</th>
                  <th scope="col" className="px-3 py-3 font-medium">Location</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Points</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    <abbr title="Registrations / check-ins" className="no-underline">Events</abbr>
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">Last check-in</th>
                  <th scope="col" className="px-3 py-3 font-medium">Joined</th>
                  <th scope="col" className="w-8 py-3 pr-4">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((member) => (
                  <tr key={member.id} className="relative transition-colors hover:bg-muted/50">
                    <td className="max-w-0 px-4 py-3 lg:w-[38%]">
                      <MemberIdentity member={member} now={now} stretched />
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">{memberLocation(member) || "—"}</td>
                    <td className="px-3 py-3 text-right font-semibold text-yrc-accent tabular-nums">
                      {member.total_points ?? 0}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      <span className="sr-only">
                        {member.registrations ?? 0} registrations, {member.check_ins ?? 0} check-ins
                      </span>
                      <span aria-hidden="true">
                        {member.registrations ?? 0} / {member.check_ins ?? 0}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">
                      {member.last_check_in_at ? formatBerlinDate(member.last_check_in_at) : "—"}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">
                      {formatBerlinDate(member.created_at)}
                    </td>
                    <td className="py-3 pr-4">
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile / tablet: cards */}
          <ul className="flex flex-col gap-3 lg:hidden" aria-label="Members">
            {rows.map((member) => (
              <li key={member.id}>
                <Card size="sm" className="relative transition-colors hover:bg-muted/50">
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <MemberIdentity member={member} now={now} stretched />
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </div>
                    <dl className="grid grid-cols-3 gap-2 text-caption">
                      <div>
                        <dt className="text-muted-foreground">Points</dt>
                        <dd className="font-semibold text-yrc-accent tabular-nums">{member.total_points ?? 0}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Events</dt>
                        <dd className="tabular-nums">
                          {member.registrations ?? 0} booked · {member.check_ins ?? 0} in
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Last check-in</dt>
                        <dd>{member.last_check_in_at ? formatBerlinDate(member.last_check_in_at) : "—"}</dd>
                      </div>
                    </dl>
                    <p className="text-caption text-muted-foreground">
                      {[memberLocation(member), `Joined ${formatBerlinDate(member.created_at)}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {total > MEMBERS_PER_PAGE && (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-caption text-muted-foreground">
            {rows.length > 0
              ? `${from + 1}–${from + rows.length} of ${total} · page ${query.page} of ${pages}`
              : `Page ${query.page} of ${pages}`}
          </p>
          <div className="flex gap-2">
            <PageLink href={query.page > 1 ? membersHref(query, { page: Math.min(query.page - 1, pages) }) : null}>
              <ChevronLeft aria-hidden="true" />
              Previous
            </PageLink>
            <PageLink href={query.page < pages ? membersHref(query, { page: query.page + 1 }) : null}>
              Next
              <ChevronRight aria-hidden="true" />
            </PageLink>
          </div>
        </nav>
      )}
    </div>
  );
}

/** Avatar, name (the link to the member), email and status badges. */
function MemberIdentity({ member, now, stretched }: { member: MemberRow; now: Date; stretched?: boolean }) {
  const blocked = isBlocked(member.banned_until, now);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar>
        {member.avatar_url && <AvatarImage src={member.avatar_url} alt="" />}
        <AvatarFallback>{initialsOf(member)}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={`/admin/members/${member.id}`}
            className={cn(
              "truncate text-body-small font-medium underline-offset-4 hover:underline",
              // The whole row / card is the click target; badges stay readable.
              stretched && "after:absolute after:inset-0 after:content-['']",
            )}
          >
            {displayName(member)}
          </Link>
          {member.is_admin && <Badge>Admin</Badge>}
          {blocked && <Badge variant="destructive">Blocked</Badge>}
          {member.leaderboard_opt_out && <Badge variant="outline">Hidden</Badge>}
        </div>
        <p className="truncate text-caption text-muted-foreground">{member.email ?? "Strava sign-in"}</p>
      </div>
    </div>
  );
}

function PageLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  const className = "h-11 gap-1 bg-background px-3 sm:h-9";
  if (!href) {
    return (
      <Button variant="outline" className={className} disabled>
        {children}
      </Button>
    );
  }
  return (
    <Button variant="outline" className={className} render={<Link href={href} />} nativeButton={false}>
      {children}
    </Button>
  );
}
