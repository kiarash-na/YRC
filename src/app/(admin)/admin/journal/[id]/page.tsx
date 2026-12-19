import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { compileMDX } from "next-mdx-remote/rsc";
import { ChevronLeft } from "lucide-react";

import { JournalPostForm } from "@/components/admin-journal-form";
import { markdownOnly, mdxComponents, stripMdxComments } from "@/components/mdx";
import { Badge } from "@/components/ui/badge";
import { requireAdmin } from "@/lib/admin";
import { getJournalPost, type JournalPost } from "@/lib/journal-admin";

export const metadata: Metadata = { title: "Journal post — YRC admin" };
export const dynamic = "force-dynamic";

/** /admin/journal/new or /admin/journal/<id>: the post editor, with a preview of the saved body. */
export default async function AdminJournalPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { admin } = await requireAdmin();
  const { id } = await params;
  let post: JournalPost | null = null;
  if (id !== "new") {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    post = await getJournalPost({ id });
    if (!post) notFound();
  }
  const { data: events } = await admin.from("events").select("id, title, event_date").order("event_date", { ascending: false }).limit(60);

  let preview: React.ReactNode = null;
  if (post?.body.trim()) {
    try {
      preview = (await compileMDX({ source: stripMdxComments(post.body), components: mdxComponents, options: { mdxOptions: markdownOnly } })).content;
    } catch {
      preview = <p className="text-destructive">The body couldn&apos;t be shown. Check the Markdown.</p>;
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link href="/admin/journal" className="flex min-h-11 w-fit items-center gap-1 text-body-small text-muted-foreground md:min-h-0">
        <ChevronLeft className="size-4" aria-hidden="true" /> Journal
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-h2">{post ? post.title : "New post"}</h1>
        {post && <Badge variant={post.status === "draft" ? "outline" : "default"}>{post.status === "draft" ? "Draft" : "Published"}</Badge>}
        {post?.status === "published" && (
          <Link href={`/journal/${post.slug}`} className="flex min-h-11 items-center text-body-small underline underline-offset-4 md:min-h-0">
            View on the site
          </Link>
        )}
      </header>
      <JournalPostForm
        post={post}
        events={(events ?? []).map((e) => ({ id: e.id as string, title: e.title as string, date: String(e.event_date).slice(0, 10) }))}
      />
      {preview && (
        <section aria-labelledby="journal-preview" className="flex flex-col gap-3 border-t border-border pt-6">
          <h2 id="journal-preview" className="text-h3">Preview (as saved)</h2>
          <div className="flex flex-col rounded-xl border border-border bg-background p-4">{preview}</div>
        </section>
      )}
    </div>
  );
}
