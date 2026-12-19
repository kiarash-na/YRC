"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import {
  MailError,
  addressesOf,
  connectWebhook,
  mailService,
  resolveMailbox,
  setNotifyEmail,
  setSignature,
  signatureFor,
  type OutgoingFile,
} from "@/lib/mail";
import { MAX_MAIL_FILES_BYTES, isMoveFolder, type MoveFolder } from "@/lib/mail-format";
import { SITE_URL } from "@/lib/site";

/**
 * Server actions behind /admin/mail (src/components/admin-mail.tsx). Every
 * one checks the admin seat, works on one mailbox ("info", "kambiz", …,
 * resolved against Resend's inbox list) and returns an ActionResult.
 */

function failure(error: unknown, what: string): ActionResult {
  if (error instanceof MailError) return { ok: false, error: error.message };
  console.error(`${what}:`, error);
  return { ok: false, error: `${what} didn't work. Try again.` };
}

async function filesOf(formData: FormData): Promise<OutgoingFile[]> {
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > MAX_MAIL_FILES_BYTES) throw new MailError("Attachments can be 4 MB together at most.");
  if (files.length > 10) throw new MailError("At most 10 attachments.");
  return Promise.all(
    files.map(async (f) => ({
      filename: f.name.slice(0, 200) || "file",
      content: Buffer.from(await f.arrayBuffer()).toString("base64"),
      contentType: f.type || "application/octet-stream",
    })),
  );
}

function text(formData: FormData, key: string, max: number): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.slice(0, max) : "";
}

/** The mailbox's signature when the form's "Add signature" box is ticked. */
async function chosenSignature(formData: FormData, address: string): Promise<string | null> {
  return formData.get("signature") === "on" ? signatureFor(address) : null;
}

function boxPath(box: string, thread?: string, folder?: string): string {
  const params = new URLSearchParams({ box: box.split("@")[0] });
  if (folder && folder !== "inbox") params.set("folder", folder);
  if (thread) params.set("thread", thread);
  return `/admin/mail?${params}`;
}

export async function sendMailAction(box: string, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    const subject = text(formData, "subject", 300).trim();
    const body = text(formData, "body", 100_000);
    if (!subject) throw new MailError("Add a subject.");
    if (!body.trim()) throw new MailError("Write a message first.");
    const { id } = await service.send(mailbox.address, {
      to: addressesOf(text(formData, "to", 4000), "To", true),
      cc: addressesOf(text(formData, "cc", 4000), "Cc"),
      bcc: addressesOf(text(formData, "bcc", 4000), "Bcc"),
      subject,
      text: body,
      attachments: await filesOf(formData),
      signature: await chosenSignature(formData, mailbox.address),
    });
    revalidatePath("/admin/mail");
    return { ok: true, message: `Sent from ${mailbox.address}`, redirectTo: boxPath(mailbox.address, undefined, "sent") + `#${id}` };
  } catch (error) {
    return failure(error, "Sending the email");
  }
}

export async function replyMailAction(box: string, threadId: string, emailId: string, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    const body = text(formData, "body", 100_000);
    if (!body.trim()) throw new MailError("Write your reply first.");
    await service.reply(mailbox.address, threadId, emailId, {
      text: body,
      replyAll: formData.get("replyAll") === "on",
      cc: addressesOf(text(formData, "cc", 4000), "Cc"),
      attachments: await filesOf(formData),
      signature: await chosenSignature(formData, mailbox.address),
    });
    revalidatePath("/admin/mail");
    return { ok: true, message: "Reply sent" };
  } catch (error) {
    return failure(error, "Sending the reply");
  }
}

export async function forwardMailAction(box: string, threadId: string, emailId: string, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    await service.forward(
      mailbox.address,
      threadId,
      emailId,
      addressesOf(text(formData, "to", 4000), "To", true),
      text(formData, "body", 20_000),
      await chosenSignature(formData, mailbox.address),
    );
    revalidatePath("/admin/mail");
    return { ok: true, message: "Forwarded" };
  } catch (error) {
    return failure(error, "Forwarding");
  }
}

export async function moveThreadAction(box: string, threadId: string, folder: MoveFolder): Promise<ActionResult> {
  await requireAdmin();
  try {
    if (!isMoveFolder(folder)) throw new MailError("Unknown folder.");
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    await service.updateThread(mailbox.address, threadId, { folder });
    revalidatePath("/admin/mail");
    const label = { inbox: "Moved to Inbox", archive: "Archived", spam: "Marked as spam", trash: "Moved to Trash" }[folder];
    return { ok: true, message: label, redirectTo: boxPath(mailbox.address) };
  } catch (error) {
    return failure(error, "Moving the conversation");
  }
}

export async function markThreadAction(box: string, threadId: string, read: boolean): Promise<ActionResult> {
  await requireAdmin();
  try {
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    await service.updateThread(mailbox.address, threadId, { read });
    revalidatePath("/admin/mail");
    return { ok: true, ...(read ? {} : { message: "Marked as unread", redirectTo: boxPath(mailbox.address) }) };
  } catch (error) {
    return failure(error, "Updating the conversation");
  }
}

export async function deleteThreadAction(box: string, threadId: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    await service.deleteThread(mailbox.address, threadId);
    revalidatePath("/admin/mail");
    return { ok: true, message: "Deleted", redirectTo: boxPath(mailbox.address, undefined, "trash") };
  } catch (error) {
    return failure(error, "Deleting the conversation");
  }
}

export async function saveNotifyAction(box: string, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  try {
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    const notify = text(formData, "notify", 300);
    await setNotifyEmail(mailbox.address, notify, user.id);
    revalidatePath("/admin/mail");
    return { ok: true, message: notify.trim() ? `Reminders for ${mailbox.address} go to ${notify.trim()}` : "Reminders off" };
  } catch (error) {
    return failure(error, "Saving the reminder address");
  }
}

export async function saveSignatureAction(box: string, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  try {
    const service = await mailService();
    const mailbox = await resolveMailbox(service, box);
    const signature = text(formData, "signature", 5000);
    await setSignature(mailbox.address, signature, user.id);
    revalidatePath("/admin/mail");
    return { ok: true, message: signature.trim() ? `Signature saved for ${mailbox.address}` : "Signature removed" };
  } catch (error) {
    return failure(error, "Saving the signature");
  }
}

export async function connectMailWebhookAction(): Promise<ActionResult> {
  await requireAdmin();
  try {
    const { created, endpoint } = await connectWebhook(SITE_URL);
    return { ok: true, message: created ? `Reminders connected (${endpoint})` : "Already connected" };
  } catch (error) {
    return failure(error, "Connecting reminders");
  }
}
