"use server";

import type { ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import {
  createJournalPost,
  deleteJournalPost,
  JournalError,
  updateJournalPost,
  type JournalInput,
  type PostStatus,
} from "@/lib/journal-admin";

/**
 * Server actions behind /admin/journal (src/components/admin-journal-form.tsx):
 * save a post as a draft or published, and delete it.
 */

function failure(error: unknown, what: string): ActionResult {
  if (error instanceof JournalError) return { ok: false, error: error.message };
  console.error(`${what}:`, error);
  return { ok: false, error: `${what} didn't work. Try again.` };
}

const UUID = /^[0-9a-f-]{36}$/i;

function inputOf(formData: FormData): JournalInput {
  const text = (key: string) => formData.get(key)?.toString() ?? "";
  const lines = (key: string) =>
    text(key)
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  const eventId = text("eventId");
  return {
    title: text("title"),
    slug: text("slug").trim() || undefined,
    excerpt: text("excerpt"),
    date: text("date"),
    author: text("author"),
    cover: text("cover"),
    tags: lines("tags"),
    highlights: lines("highlights"),
    body: text("body"),
    eventId: eventId && UUID.test(eventId) ? eventId : null,
  };
}

/** Saves the form; the pressed button's `status` says draft or published. */
export async function saveJournalPostAction(id: string | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const status: PostStatus = formData.get("status") === "published" ? "published" : "draft";
  try {
    const input = inputOf(formData);
    if (id) {
      if (!UUID.test(id)) throw new JournalError("That post doesn't exist.");
      const post = await updateJournalPost(id, input, status);
      return {
        ok: true,
        message: status === "published" ? `Published: /journal/${post.slug}` : "Draft saved",
        redirectTo: `/admin/journal/${post.id}`,
      };
    }
    const post = await createJournalPost(input, status);
    return { ok: true, message: status === "published" ? `Published: /journal/${post.slug}` : "Draft saved", redirectTo: `/admin/journal/${post.id}` };
  } catch (error) {
    return failure(error, "Saving the post");
  }
}

export async function deleteJournalPostAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    if (!UUID.test(id)) throw new JournalError("That post doesn't exist.");
    await deleteJournalPost(id);
    return { ok: true, message: "Post deleted", redirectTo: "/admin/journal" };
  } catch (error) {
    return failure(error, "Deleting the post");
  }
}
