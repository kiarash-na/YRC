import "server-only";

import { revalidatePath } from "next/cache";

import { ToolInputError } from "@/lib/agent/errors";
import type { EmailPreview } from "@/lib/agent/event-preview";
import type { AgentTool } from "@/lib/agent/tools";
import {
  addressesOf,
  mailService,
  resolveMailbox,
  signatureFor,
  MailError,
  type Mailbox,
  type MailMessage,
  type OutgoingFile,
} from "@/lib/mail";
import {
  addressLabel,
  FOLDER_LABELS,
  forwardSubject,
  htmlToText,
  isMailFolder,
  isMoveFolder,
  mailDate,
  replySubject,
  splitAddress,
  withoutQuotedHistory,
  type MailFolder,
} from "@/lib/mail-format";

import { mediaKey } from "@/lib/media";
import { clip, FOR_MAIL, FOR_MAIL_PNG, isClip, picture } from "@/lib/media-store";

/**
 * The Agent's mail tools: read the admin mailboxes (kambiz@, info@ on
 * Resend Inboxes, src/lib/mail.ts) and write, reply, forward and file
 * email. Sending and filing are mutating: each shows an approval card with
 * the email exactly as it goes out (EmailPreview). The Agent never deletes
 * mail for good; "delete" moves a conversation to Trash.
 * In e2e test mode mailService() is the in-memory mailbox, so these run
 * unchanged there.
 */

type Input = Record<string, unknown>;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

function str(input: Input, key: string, max = 500, required = false): string | undefined {
  const value = input[key];
  if (value == null || value === "") {
    if (required) throw new ToolInputError(`"${key}" is required.`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`"${key}" must be a string.`);
  return value.trim().slice(0, max);
}

/** Address lists may come as one string or an array. */
function addresses(input: Input, key: string, required = false): string[] {
  const value = input[key];
  if (value != null && typeof value !== "string" && !Array.isArray(value)) {
    throw new ToolInputError(`"${key}" must be an address or a list of addresses.`);
  }
  try {
    return addressesOf(value as string | string[] | undefined, key, required);
  } catch (error) {
    if (error instanceof MailError) throw new ToolInputError(error.message);
    throw error;
  }
}

async function mailbox(input: Input, key = "mailbox"): Promise<{ box: Mailbox; boxes: Mailbox[] }> {
  const service = await mailService();
  const raw = input[key];
  if (raw != null && typeof raw !== "string") throw new ToolInputError(`"${key}" must be an address like info@yasrise.run.`);
  try {
    const box = await resolveMailbox(service, raw);
    return { box, boxes: await service.listMailboxes() };
  } catch (error) {
    if (error instanceof MailError) throw new ToolInputError(error.message);
    throw error;
  }
}

const sender = (box: Mailbox) => (box.fromName ? `${box.fromName} <${box.address}>` : box.address);

/** The text of one email, without the quoted history of earlier ones. */
function readable(message: MailMessage, max = 6000): string {
  const text = message.text?.trim() ? message.text : message.html ? htmlToText(message.html) : "";
  const fresh = withoutQuotedHistory(text) || text.trim();
  return fresh.length > max ? `${fresh.slice(0, max)}\n[…cut, ${fresh.length - max} more characters]` : fresh;
}

const MAX_CHAT_FILES_BYTES = 10 * 1024 * 1024;

/**
 * Files from the chat (paths in its "Attached files:" list) as email
 * attachments, at most 10 MB in all. Photos go as JPEG (a PNG as PNG) and
 * clips as they are on the site: the originals may carry the place they were taken at.
 */
async function chatFiles(input: Input): Promise<OutgoingFile[]> {
  const raw = input.attachments;
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.some((p) => typeof p !== "string")) {
    throw new ToolInputError('"attachments" must be a list of media paths from the chat, e.g. ["/YRC/Events/poster.jpg"].');
  }
  const paths = [...new Set((raw as string[]).map((p) => p.trim()).filter(Boolean))].slice(0, 10);
  const files: OutgoingFile[] = [];
  let total = 0;
  for (const path of paths) {
    const key = mediaKey(path);
    if (!key) throw new ToolInputError(`"${path}" isn't a media path from the chat.`);
    const tooMuch = "The attachments are over 10 MB together; attach fewer or link to them instead.";
    let bytes: Uint8Array | undefined;
    let type = "video/mp4";
    if (isClip(key)) {
      const file = await clip(path).catch(() => null);
      if (file && total + file.size > MAX_CHAT_FILES_BYTES) throw new ToolInputError(tooMuch);
      if (file) bytes = new Uint8Array(await file.arrayBuffer());
    } else {
      const photo = await picture(path, /\.png$/i.test(key) ? FOR_MAIL_PNG : FOR_MAIL).catch(() => null);
      if (photo) ({ bytes, type } = photo);
    }
    if (!bytes) throw new ToolInputError(`Couldn't load ${path} from the media library.`);
    total += bytes.length;
    if (total > MAX_CHAT_FILES_BYTES) throw new ToolInputError(tooMuch);
    files.push({
      filename: `${(key.split("/").pop() ?? "file").replace(/\.[^.]+$/, "")}.${type === "image/jpeg" ? "jpg" : type.split("/")[1]}`,
      content: Buffer.from(bytes).toString("base64"),
      contentType: type,
    });
  }
  return files;
}

function attachmentNames(input: Input): string[] {
  return Array.isArray(input.attachments)
    ? input.attachments.filter((p): p is string => typeof p === "string").map((p) => p.split("/").pop() || p)
    : [];
}

/** The email a reply or forward answers: the one named, or the latest from someone else. */
async function originalOf(input: Input, { inboundOnly }: { inboundOnly: boolean }) {
  const { box } = await mailbox(input);
  const threadId = str(input, "thread_id", 200, true)!;
  const service = await mailService();
  const thread = await service.getThread(box.address, threadId).catch((error: unknown) => {
    throw new ToolInputError(`No conversation ${threadId} in ${box.address}: ${error instanceof Error ? error.message : "not found"}. Use list_mail for ids.`);
  });
  const emailId = str(input, "email_id", 200);
  const email = emailId
    ? thread.messages.find((m) => m.id === emailId)
    : [...thread.messages].reverse().find((m) => !inboundOnly || m.direction === "inbound");
  if (!email) {
    throw new ToolInputError(
      emailId
        ? `Email ${emailId} isn't in that conversation.`
        : "This conversation has no email from someone else to reply to. To follow up on your own email, use send_mail.",
    );
  }
  if (inboundOnly && email.direction !== "inbound") {
    throw new ToolInputError("That email was sent from here. Reply to an email you received, or follow up with send_mail.");
  }
  return { box, thread, email };
}

const own = (list: string[], box: Mailbox) => list.filter((a) => splitAddress(a).email.toLowerCase() !== box.address);

function revalidateMail() {
  revalidatePath("/admin/mail");
}

const MAILBOX = { type: "string", description: 'The mailbox: "info@yasrise.run" or "kambiz@yasrise.run" (or just "info" / "kambiz")' };
const FILES = {
  type: "array",
  items: { type: "string" },
  description: "Media paths from this chat to attach, e.g. a poster (at most 10 MB together)",
};

const SIGNATURE = {
  type: "boolean",
  description:
    "Add the mailbox's saved signature under the text (the default when it has one). Set false to leave it off. Never type the signature block into body yourself.",
};

/** The mailbox's saved signature, unless the call turned it off. */
async function signatureOf(input: Input, address: string): Promise<string | null> {
  if (input.signature === false) return null;
  return signatureFor(address);
}

export const mailTools: AgentTool[] = [
  // ----- read -----
  {
    mutates: false,
    definition: {
      name: "list_mail",
      description:
        "List conversations in the admin mailboxes (newest first): id, subject, from, to, when, unread, number of emails, attachments. Without `mailbox` it lists every mailbox's folder. `search` finds words in subject, sender and text. Also gives each mailbox's unread count.",
      input_schema: obj({
        mailbox: MAILBOX,
        folder: { type: "string", enum: ["inbox", "sent", "archive", "spam", "trash"], description: "Default inbox" },
        unread_only: { type: "boolean" },
        search: { type: "string" },
        limit: { type: "integer", description: "Per mailbox, default 15, max 50" },
      }),
    },
    summarize: (i) => `List mail${i.mailbox ? ` in ${i.mailbox}` : ""}`,
    run: async (input) => {
      const service = await mailService();
      const all = await service.listMailboxes();
      const boxes = input.mailbox ? [(await mailbox(input)).box] : all;
      const folder: MailFolder = isMailFolder(input.folder) ? input.folder : "inbox";
      const limit = Math.min(Math.max(Number(input.limit) || 15, 1), 50);
      const lists = await Promise.all(
        boxes.map(async (box) => {
          const { threads, hasMore } = await service.listThreads(box.address, {
            folder,
            limit,
            unreadOnly: input.unread_only === true,
            query: str(input, "search", 200),
          });
          return {
            mailbox: box.address,
            folder: FOLDER_LABELS[folder],
            more_older: hasMore,
            conversations: threads.map((t) => ({
              thread_id: t.id,
              subject: t.subject || "(no subject)",
              from: t.from,
              to: t.to,
              when: mailDate(t.receivedAt),
              received_at: t.receivedAt,
              unread: !t.read,
              emails: t.emailCount,
              attachments: t.hasAttachment,
            })),
          };
        }),
      );
      return {
        mailboxes: all.map((m) => ({ address: m.address, name: m.name, from_name: m.fromName, unread: m.unread })),
        lists,
      };
    },
  },
  {
    mutates: false,
    definition: {
      name: "read_mail_thread",
      description:
        "Read one conversation: every email's id, direction (inbound = received), from, to, cc, date, subject, text (quoted history cut) and attachment names. Read it before replying.",
      input_schema: obj({ mailbox: MAILBOX, thread_id: { type: "string" } }, ["thread_id"]),
    },
    summarize: (i) => `Read conversation ${i.thread_id}`,
    run: async (input) => {
      const { box } = await mailbox(input);
      const thread = await (await mailService()).getThread(box.address, str(input, "thread_id", 200, true)!);
      return {
        mailbox: box.address,
        thread_id: thread.id,
        subject: thread.subject,
        folder: FOLDER_LABELS[thread.folder],
        unread: !thread.read,
        admin_url: `/admin/mail?box=${box.address.split("@")[0]}&thread=${thread.id}`,
        emails: thread.messages.map((m) => ({
          email_id: m.id,
          direction: m.direction,
          from: m.from,
          to: m.to,
          ...(m.cc.length ? { cc: m.cc } : {}),
          ...(m.replyTo.length ? { reply_to: m.replyTo } : {}),
          when: mailDate(m.receivedAt),
          subject: m.subject,
          text: readable(m),
          ...(m.attachments.length ? { attachments: m.attachments.map((a) => a.filename) } : {}),
        })),
      };
    },
  },

  // ----- write -----
  {
    mutates: true,
    definition: {
      name: "send_mail",
      description:
        "Send a new email from one of the admin mailboxes (a personal email, not the newsletter). body is plain text: blank lines between paragraphs, links as plain URLs; sign off as the mailbox's sender. Draft the text in chat first if the admin hasn't seen it.",
      input_schema: obj(
        {
          from_mailbox: MAILBOX,
          to: { type: "array", items: { type: "string" }, description: 'Addresses, e.g. ["Lena Fischer <lena@example.com>"]' },
          cc: { type: "array", items: { type: "string" } },
          bcc: { type: "array", items: { type: "string" } },
          subject: { type: "string" },
          body: { type: "string" },
          attachments: FILES,
          signature: SIGNATURE,
        },
        ["from_mailbox", "to", "subject", "body"],
      ),
    },
    summarize: (i) => `Send email “${i.subject}” from ${i.from_mailbox}`,
    prepare: async (input) => {
      const { box } = await mailbox(input, "from_mailbox");
      const to = addresses(input, "to", true);
      const preview: EmailPreview = {
        kind: "email",
        mode: "new",
        from: sender(box),
        to,
        cc: addresses(input, "cc"),
        bcc: addresses(input, "bcc"),
        subject: str(input, "subject", 300, true)!,
        body: str(input, "body", 50_000, true)!,
        attachments: attachmentNames(input),
        signature: await signatureOf(input, box.address),
      };
      return { summary: `Send “${preview.subject}” from ${box.address} to ${to.map(addressLabel).join(", ")}`, preview };
    },
    run: async (input) => {
      const { box } = await mailbox(input, "from_mailbox");
      const sent = await (await mailService()).send(box.address, {
        to: addresses(input, "to", true),
        cc: addresses(input, "cc"),
        bcc: addresses(input, "bcc"),
        subject: str(input, "subject", 300, true)!,
        text: str(input, "body", 50_000, true)!,
        attachments: await chatFiles(input),
        signature: await signatureOf(input, box.address),
      });
      revalidateMail();
      return { sent: true, id: sent.id, from: box.address };
    },
  },
  {
    mutates: true,
    definition: {
      name: "reply_mail",
      description:
        "Reply in a conversation, from the mailbox it arrived in. Answers the latest received email unless email_id names another; the original is quoted below. reply_all also writes to everyone else on it.",
      input_schema: obj(
        {
          mailbox: MAILBOX,
          thread_id: { type: "string" },
          email_id: { type: "string", description: "Default: the latest received email" },
          body: { type: "string" },
          reply_all: { type: "boolean" },
          cc: { type: "array", items: { type: "string" } },
          attachments: FILES,
          signature: SIGNATURE,
        },
        ["mailbox", "thread_id", "body"],
      ),
    },
    summarize: (i) => `Reply in conversation ${i.thread_id}`,
    prepare: async (input) => {
      const { box, email } = await originalOf(input, { inboundOnly: true });
      const replyTo = email.replyTo.length ? email.replyTo : [email.from];
      const others = input.reply_all === true ? own([...email.to, ...email.cc], box) : [];
      const preview: EmailPreview = {
        kind: "email",
        mode: "reply",
        from: sender(box),
        to: replyTo,
        cc: [...new Set([...others, ...addresses(input, "cc")])],
        bcc: [],
        subject: replySubject(email.subject),
        body: str(input, "body", 50_000, true)!,
        attachments: attachmentNames(input),
        signature: await signatureOf(input, box.address),
        quoting: `${addressLabel(email.from)} · ${mailDate(email.receivedAt)}`,
      };
      return { summary: `Reply to ${addressLabel(email.from)}: “${preview.subject}”`, preview };
    },
    run: async (input) => {
      const { box, thread, email } = await originalOf(input, { inboundOnly: true });
      const sent = await (await mailService()).reply(box.address, thread.id, email.id, {
        text: str(input, "body", 50_000, true)!,
        replyAll: input.reply_all === true,
        cc: addresses(input, "cc"),
        attachments: await chatFiles(input),
        signature: await signatureOf(input, box.address),
      });
      revalidateMail();
      return { sent: true, id: sent.id, to: addressLabel(email.replyTo[0] ?? email.from) };
    },
  },
  {
    mutates: true,
    definition: {
      name: "forward_mail",
      description: "Forward an email (with its attachments) to other addresses, with an optional note above it. Default: the latest email of the conversation.",
      input_schema: obj(
        {
          mailbox: MAILBOX,
          thread_id: { type: "string" },
          email_id: { type: "string" },
          to: { type: "array", items: { type: "string" } },
          body: { type: "string", description: "Optional note above the forwarded email" },
          signature: SIGNATURE,
        },
        ["mailbox", "thread_id", "to"],
      ),
    },
    summarize: (i) => `Forward an email from conversation ${i.thread_id}`,
    prepare: async (input) => {
      const { box, email } = await originalOf(input, { inboundOnly: false });
      const to = addresses(input, "to", true);
      const preview: EmailPreview = {
        kind: "email",
        mode: "forward",
        from: sender(box),
        to,
        cc: [],
        bcc: [],
        subject: forwardSubject(email.subject),
        body: str(input, "body", 20_000) ?? "",
        attachments: email.attachments.map((a) => a.filename),
        signature: await signatureOf(input, box.address),
        quoting: `${addressLabel(email.from)} · ${mailDate(email.receivedAt)}`,
      };
      return { summary: `Forward “${email.subject || "(no subject)"}” to ${to.map(addressLabel).join(", ")}`, preview };
    },
    run: async (input) => {
      const { box, thread, email } = await originalOf(input, { inboundOnly: false });
      const sent = await (await mailService()).forward(
        box.address,
        thread.id,
        email.id,
        addresses(input, "to", true),
        str(input, "body", 20_000) ?? "",
        await signatureOf(input, box.address),
      );
      revalidateMail();
      return { forwarded: true, id: sent.id };
    },
  },
  {
    mutates: true,
    definition: {
      name: "file_mail_thread",
      description:
        'File a conversation: move it to inbox, archive, spam or trash ("delete" = trash; nothing is deleted for good), and/or mark it read or unread.',
      input_schema: obj(
        {
          mailbox: MAILBOX,
          thread_id: { type: "string" },
          folder: { type: "string", enum: ["inbox", "archive", "spam", "trash"] },
          read: { type: "boolean" },
        },
        ["mailbox", "thread_id"],
      ),
    },
    summarize: (i) => `File conversation ${i.thread_id}`,
    prepare: async (input) => {
      if (input.folder != null && !isMoveFolder(input.folder)) throw new ToolInputError('"folder" must be inbox, archive, spam or trash.');
      if (input.folder == null && typeof input.read !== "boolean") throw new ToolInputError('Give "folder", "read" or both.');
      const { box } = await mailbox(input);
      const thread = await (await mailService()).getThread(box.address, str(input, "thread_id", 200, true)!).catch(() => {
        throw new ToolInputError(`No conversation ${String(input.thread_id)} in ${box.address}. Use list_mail for ids.`);
      });
      const steps = [
        isMoveFolder(input.folder) ? `move to ${FOLDER_LABELS[input.folder]}` : "",
        typeof input.read === "boolean" ? `mark ${input.read ? "read" : "unread"}` : "",
      ].filter(Boolean);
      return { summary: `“${thread.subject || "(no subject)"}” (${box.address}): ${steps.join(", ")}` };
    },
    run: async (input) => {
      const { box } = await mailbox(input);
      await (await mailService()).updateThread(box.address, str(input, "thread_id", 200, true)!, {
        ...(isMoveFolder(input.folder) ? { folder: input.folder } : {}),
        ...(typeof input.read === "boolean" ? { read: input.read } : {}),
      });
      revalidateMail();
      return { done: true };
    },
  },
];
