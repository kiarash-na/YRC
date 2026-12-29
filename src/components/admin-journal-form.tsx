"use client";

import { FolderOpen, Send, Save, Trash2 } from "lucide-react";
import { useId, useRef } from "react";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { MediaUploadField } from "@/components/admin-media-field";
import { useMediaPicker } from "@/components/admin-media-library";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteJournalPostAction, saveJournalPostAction } from "@/lib/actions/journal";
import type { JournalPost } from "@/lib/journal-admin";
import { MEDIA_FOLDERS } from "@/lib/media-folders";
import { cn } from "@/lib/utils";

/*
 * The journal post editor (/admin/journal/<id>): Markdown body, cover,
 * highlights, tags. "Save draft" keeps it off the site; "Publish" puts it on
 * /journal. Agent-written drafts open here for the last read.
 */

const fieldClass =
  "border-input bg-background ring-ring/24 focus-visible:border-ring w-full rounded-lg border px-2.5 py-2 text-base outline-none focus-visible:ring-2 md:text-sm";
const labelClass = "text-caption font-medium";

export function JournalPostForm({ post, events }: { post: JournalPost | null; events: { id: string; title: string; date: string }[] }) {
  const id = useId();
  const folder = post ? `${MEDIA_FOLDERS.journal}/${post.slug}` : MEDIA_FOLDERS.journal;
  const highlights = useRef<HTMLTextAreaElement>(null);
  const { pick, dialog } = useMediaPicker();

  async function addHighlights() {
    const picked = await pick({ multiple: true });
    const field = highlights.current;
    if (!field || !picked.length) return;
    field.value = [field.value.trimEnd(), ...picked.map(({ path }) => path)].filter(Boolean).join("\n");
  }

  return (
    <div className="flex flex-col gap-6">
      <ActionForm action={saveJournalPostAction.bind(null, post?.id ?? null)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-title`} className={labelClass}>Title</label>
          <Input id={`${id}-title`} name="title" required maxLength={160} defaultValue={post?.title} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-slug`} className={labelClass}>Slug</label>
            <Input id={`${id}-slug`} name="slug" maxLength={90} defaultValue={post?.slug} placeholder="from the title" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-date`} className={labelClass}>Date</label>
            <Input id={`${id}-date`} name="date" type="date" defaultValue={post?.date ?? new Date().toISOString().slice(0, 10)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-author`} className={labelClass}>Author</label>
            <Input id={`${id}-author`} name="author" maxLength={80} defaultValue={post?.author ?? "Yas Rise Community"} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-excerpt`} className={labelClass}>Excerpt (the line on the journal list)</label>
          <textarea id={`${id}-excerpt`} name="excerpt" rows={2} maxLength={300} defaultValue={post?.excerpt} className={fieldClass} />
        </div>
        <MediaUploadField name="cover" label="Cover image" defaultValue={post?.cover ?? ""} folder={folder} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-body`} className={labelClass}>Body (Markdown: ## headings, **bold**, - lists, [links](https://…))</label>
          <textarea id={`${id}-body`} name="body" rows={18} required maxLength={60000} defaultValue={post?.body} className={cn(fieldClass, "font-mono")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-tags`} className={labelClass}>Tags (comma-separated)</label>
            <Input id={`${id}-tags`} name="tags" defaultValue={post?.tags.join(", ")} placeholder="community, long run" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-event`} className={labelClass}>Event (optional)</label>
            <select id={`${id}-event`} name="eventId" defaultValue={post?.eventId ?? ""} className={cn(fieldClass, "min-h-11 md:min-h-0")}>
              <option value="">None</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.date} · {e.title}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-highlights`} className={labelClass}>Highlights (media paths, one per line: the photo and clip strip under the post)</label>
          <textarea ref={highlights} id={`${id}-highlights`} name="highlights" rows={3} defaultValue={post?.highlights.join("\n")} className={cn(fieldClass, "font-mono")} />
          <Button type="button" variant="outline" className="w-fit gap-1.5" onClick={addHighlights}>
            <FolderOpen aria-hidden="true" />
            Add from the library
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <SubmitButton name="status" value="draft" variant="outline" icon={<Save />}>
            {post?.status === "published" ? "Unpublish (draft)" : "Save draft"}
          </SubmitButton>
          <SubmitButton name="status" value="published" icon={<Send />}>
            {post?.status === "published" ? "Save" : "Publish"}
          </SubmitButton>
        </div>
      </ActionForm>
      {dialog}
      {post && (
        <ActionForm action={deleteJournalPostAction.bind(null, post.id)} confirm={`Delete "${post.title}"? This can't be undone.`}>
          <SubmitButton variant="ghost" icon={<Trash2 />} className="text-destructive">
            Delete post
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
