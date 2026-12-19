import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin";
import { JournalError, listJournalPosts, type JournalPost } from "@/lib/journal-admin";

export const metadata: Metadata = { title: "Journal — YRC admin" };
export const dynamic = "force-dynamic";

/** Every journal post, drafts first. The Agent writes drafts here too. */
export default async function AdminJournalPage() {
  await requireAdmin();
  let posts: JournalPost[] = [];
  let error: string | null = null;
  try {
    posts = await listJournalPosts();
  } catch (e) {
    error = e instanceof JournalError ? e.message : "Couldn't load the journal.";
  }
  const drafts = posts.filter((p) => p.status === "draft");
  const published = posts.filter((p) => p.status === "published");

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h2">Journal</h1>
          <p className="text-body-small text-muted-foreground">
            Posts on <Link href="/journal" className="underline underline-offset-4">/journal</Link>. Drafts stay here until published; the{" "}
            <Link href="/admin/agent" className="underline underline-offset-4">Agent</Link> can write them from a voice note or an event.
          </p>
        </div>
        <Button render={<Link href="/admin/journal/new" />} nativeButton={false} className="gap-1.5">
          <Plus aria-hidden="true" /> New post
        </Button>
      </header>
      {error && <p className="text-body-small text-destructive">{error}</p>}
      <PostList title="Drafts" posts={drafts} empty="No drafts." />
      <PostList title="Published" posts={published} empty="Nothing published yet." />
    </div>
  );
}

function PostList({ title, posts, empty }: { title: string; posts: JournalPost[]; empty: string }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="text-h3">
        {title} <span className="text-body-small font-normal text-muted-foreground">({posts.length})</span>
      </h2>
      {posts.length === 0 ? (
        <p className="text-body-small text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-background">
          {posts.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/journal/${p.id}`} className="flex min-h-11 flex-col gap-1 px-4 py-3 hover:bg-muted/60 sm:flex-row sm:items-center sm:gap-3">
                <span className="min-w-0 flex-1 truncate text-body-small font-semibold">{p.title}</span>
                <span className="flex items-center gap-2 text-caption text-muted-foreground">
                  {p.status === "draft" && <Badge variant="outline">Draft</Badge>}
                  {p.date}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
