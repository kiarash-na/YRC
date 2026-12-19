import "server-only";

import { Resend } from "resend";

import { isE2ERequest } from "@/lib/e2e";
import {
  AddressError,
  forwardSubject,
  parseAddressList,
  emailHtml,
  quoteOf,
  replySubject,
  snippet,
  textToHtml,
  withSignature,
  SIGNATURE_MAX,
  type MailFolder,
  type MoveFolder,
} from "@/lib/mail-format";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The admin mailbox: a thin layer over Resend Inboxes (one inbox per
 * address on yasrise.run, e.g. kambiz@ and info@). Resend stores the mail,
 * threads it and files it in folders; this reads and acts on it for
 * /admin/mail and the Agent's mail tools. Server-only; callers run
 * requireAdmin() first.
 *
 * New mail: Resend posts `inbox.email.received` to /api/mail/webhook, which
 * sends the short "you have new email" reminder to the inbox's notify
 * address (`mail_settings`, set on /admin/mail). The webhook's signing
 * secret is read from Resend's API with the same key, so nothing extra has
 * to be configured on Vercel.
 *
 * In e2e test mode `mailService()` returns an in-memory mailbox
 * (src/lib/mail-fixtures.ts): no Resend calls, no DB writes.
 */

export class MailError extends Error {}

export interface Mailbox {
  id: string;
  name: string;
  address: string;
  fromName: string;
  unread: number;
  lastReceived: string | null;
}

export interface ThreadSummary {
  id: string;
  subject: string;
  from: string;
  to: string[];
  emailCount: number;
  hasAttachment: boolean;
  read: boolean;
  receivedAt: string;
  folder: MailFolder;
}

export interface MailAttachment {
  id: string;
  filename: string;
  size: number | null;
}

export interface MailMessage {
  id: string;
  direction: "inbound" | "outbound";
  from: string;
  to: string[];
  cc: string[];
  replyTo: string[];
  subject: string;
  html: string | null;
  text: string | null;
  attachments: MailAttachment[];
  read: boolean;
  receivedAt: string;
}

export interface MailThread {
  id: string;
  subject: string;
  folder: MailFolder;
  read: boolean;
  messages: MailMessage[];
}

export interface OutgoingFile {
  filename: string;
  /** base64 */
  content: string;
  contentType: string;
}

export interface NewMail {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  attachments?: OutgoingFile[];
  /** The mailbox's signature, added under the text (null: none). */
  signature?: string | null;
}

export interface ReplyMail {
  text: string;
  replyAll?: boolean;
  cc?: string[];
  attachments?: OutgoingFile[];
  /** The mailbox's signature, added under the reply and above the quote. */
  signature?: string | null;
}

export interface ThreadQuery {
  folder?: MailFolder;
  unreadOnly?: boolean;
  query?: string;
  limit?: number;
  after?: string;
}

export interface MailService {
  listMailboxes(): Promise<Mailbox[]>;
  listThreads(address: string, q?: ThreadQuery): Promise<{ threads: ThreadSummary[]; hasMore: boolean }>;
  getThread(address: string, threadId: string): Promise<MailThread>;
  updateThread(address: string, threadId: string, change: { read?: boolean; folder?: MoveFolder }): Promise<void>;
  deleteThread(address: string, threadId: string): Promise<void>;
  send(address: string, mail: NewMail): Promise<{ id: string }>;
  reply(address: string, threadId: string, emailId: string, mail: ReplyMail): Promise<{ id: string }>;
  forward(address: string, threadId: string, emailId: string, to: string[], text: string, signature?: string | null): Promise<{ id: string }>;
  attachmentUrl(emailId: string, attachmentId: string): Promise<string>;
}

// ---------------------------------------------------------------------------
// Resend
// ---------------------------------------------------------------------------

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

function client(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new MailError("RESEND_API_KEY is not set on the server.");
  return new Resend(key);
}

function unwrap<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error || res.data == null) throw new MailError(`${what} failed: ${res.error?.message ?? "no data"}`);
  return res.data;
}

let mailboxCache: { at: number; list: Mailbox[] } | null = null;

function asFolder(value: string): MailFolder {
  return (["inbox", "sent", "archive", "spam", "trash"] as const).find((f) => f === value) ?? "inbox";
}

function message(m: {
  id: string;
  direction: "inbound" | "outbound";
  from: string;
  to: string[];
  cc: string[];
  reply_to: string[];
  subject: string | null;
  html: string | null;
  text: string | null;
  attachments: { id: string; filename: string | null; size: number | null }[];
  read: boolean;
  received_at: string;
}): MailMessage {
  return {
    id: m.id,
    direction: m.direction,
    from: m.from,
    to: m.to ?? [],
    cc: m.cc ?? [],
    replyTo: m.reply_to ?? [],
    subject: m.subject ?? "",
    html: m.html,
    text: m.text,
    attachments: (m.attachments ?? []).map((a) => ({ id: a.id, filename: a.filename ?? "attachment", size: a.size })),
    read: m.read,
    receivedAt: m.received_at,
  };
}

function files(list: readonly OutgoingFile[] | undefined) {
  return (list ?? []).map((f) => ({ filename: f.filename, content: f.content, contentType: f.contentType }));
}

const resendMail: MailService = {
  async listMailboxes() {
    if (mailboxCache && Date.now() - mailboxCache.at < 30_000) return mailboxCache.list;
    const res = unwrap(await client().inboxes.list({ limit: 100 }), "List inboxes");
    const list = res.data
      .map((i) => ({
        id: i.id,
        name: i.name ?? i.email_address,
        address: i.email_address.toLowerCase(),
        fromName: i.from_name ?? "",
        unread: i.unread,
        lastReceived: i.last_received,
      }))
      .sort((a, b) => a.address.localeCompare(b.address));
    mailboxCache = { at: Date.now(), list };
    return list;
  },

  async listThreads(address, q = {}) {
    const folder = q.folder ?? "inbox";
    const limit = Math.min(Math.max(q.limit ?? 30, 1), 100);
    const query = q.query?.trim();
    const base = { emailAddress: address, folders: [folder], limit, ...(q.after ? { after: q.after } : {}) };
    const res = query
      ? unwrap(await client().inboxes.threads.search({ ...base, query: query.slice(0, 200) }), "Search mail")
      : unwrap(
          await client().inboxes.threads.list({ ...base, ...(q.unreadOnly ? { read: false } : {}) }),
          "List threads",
        );
    return {
      hasMore: res.has_more,
      threads: res.data.map((t) => ({
        id: t.id,
        subject: t.subject ?? "",
        from: t.from ?? "",
        to: t.to ?? [],
        emailCount: t.email_count,
        hasAttachment: t.has_attachment,
        read: t.read,
        receivedAt: t.received_at,
        folder: asFolder(t.folder),
      })),
    };
  },

  async getThread(address, threadId) {
    const resend = client();
    const [summary, emails] = await Promise.all([
      resend.inboxes.threads.get({ emailAddress: address, threadId }),
      resend.inboxes.threads.emails.list({ emailAddress: address, threadId, limit: 100 }),
    ]);
    const thread = unwrap(summary, "Open thread");
    const list = unwrap(emails, "Read thread");
    return {
      id: thread.id,
      subject: thread.subject ?? "",
      folder: asFolder(thread.folder),
      read: thread.read,
      messages: list.data.map(message).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)),
    };
  },

  async updateThread(address, threadId, change) {
    if (change.read === undefined && change.folder === undefined) return;
    unwrap(
      await client().inboxes.threads.update({
        emailAddress: address,
        threadId,
        ...(change.read !== undefined ? { read: change.read } : {}),
        ...(change.folder ? { folder: change.folder } : {}),
      } as Parameters<Resend["inboxes"]["threads"]["update"]>[0]),
      "Update thread",
    );
    mailboxCache = null;
  },

  async deleteThread(address, threadId) {
    unwrap(await client().inboxes.threads.remove({ emailAddress: address, threadId }), "Delete thread");
    mailboxCache = null;
  },

  async send(address, mail) {
    const resend = client();
    const draft = unwrap(
      await resend.inboxes.drafts.create({
        emailAddress: address,
        to: mail.to,
        ...(mail.cc?.length ? { cc: mail.cc } : {}),
        ...(mail.bcc?.length ? { bcc: mail.bcc } : {}),
        subject: mail.subject,
        text: withSignature(mail.text, mail.signature),
        html: emailHtml({ body: mail.text, signature: mail.signature }),
        ...(mail.attachments?.length ? { attachments: files(mail.attachments) } : {}),
      }),
      "Create the email",
    );
    const sent = await resend.inboxes.drafts.send({ emailAddress: address, draftId: draft.id });
    if (sent.error) {
      // Don't leave a half-made draft behind.
      await resend.inboxes.drafts.remove({ emailAddress: address, draftId: draft.id }).catch(() => undefined);
    }
    return { id: unwrap(sent, "Send the email").id };
  },

  async reply(address, threadId, emailId, mail) {
    const resend = client();
    const original = await resend.inboxes.threads.emails.get({ emailAddress: address, threadId, emailId });
    const o = original.data;
    const quote = quoteOf(o ? { from: o.from, receivedAt: o.received_at, text: o.text } : null);
    const body = withSignature(mail.text.trim(), mail.signature);
    const res = await resend.inboxes.threads.emails.reply({
      emailAddress: address,
      threadId,
      emailId,
      text: quote ? `${body}\n\n${quote}` : body,
      html: emailHtml({ body: mail.text, signature: mail.signature, quote }),
      ...(o?.subject ? { subject: replySubject(o.subject) } : {}),
      ...(mail.replyAll ? { replyAll: true } : {}),
      ...(mail.cc?.length ? { cc: mail.cc } : {}),
      ...(mail.attachments?.length ? { attachments: files(mail.attachments) } : {}),
    });
    return { id: unwrap(res, "Send the reply").id };
  },

  async forward(address, threadId, emailId, to, text, signature) {
    const resend = client();
    const original = await resend.inboxes.threads.emails.get({ emailAddress: address, threadId, emailId });
    const note = withSignature(text.trim(), signature);
    const res = await resend.inboxes.threads.emails.forward({
      emailAddress: address,
      threadId,
      emailId,
      to,
      ...(note.trim() ? { text: note, html: emailHtml({ body: text, signature }) } : {}),
      subject: forwardSubject(original.data?.subject),
    });
    return { id: unwrap(res, "Forward the email").id };
  },

  async attachmentUrl(emailId, attachmentId) {
    const resend = client();
    const received = await resend.emails.receiving.attachments.get({ emailId, id: attachmentId });
    if (received.data?.download_url) return received.data.download_url;
    const sent = await resend.emails.attachments.get({ emailId, id: attachmentId });
    if (sent.data?.download_url) return sent.data.download_url;
    throw new MailError("That attachment can't be downloaded any more.");
  },
};

/** The mailbox for this request: Resend, or the in-memory one in e2e test mode. */
export async function mailService(): Promise<MailService> {
  if (await isE2ERequest()) return (await import("@/lib/mail-fixtures")).fixtureMail();
  return resendMail;
}

/**
 * The mailbox a name refers to: its address, its id, the part before the @
 * ("info", "kambiz") or its display name. Throws MailError naming the
 * mailboxes there are.
 */
export async function resolveMailbox(service: MailService, key: unknown): Promise<Mailbox> {
  const list = await service.listMailboxes();
  if (list.length === 0) throw new MailError("No mailboxes are set up in Resend yet.");
  const wanted = typeof key === "string" ? key.trim().toLowerCase() : "";
  if (!wanted) return list[0];
  const found = list.find(
    (m) =>
      m.address === wanted ||
      m.id === wanted ||
      m.address.split("@")[0] === wanted.split("@")[0] ||
      m.name.toLowerCase() === wanted,
  );
  if (!found) throw new MailError(`No mailbox "${key}". The mailboxes: ${list.map((m) => m.address).join(", ")}.`);
  return found;
}

/** To/Cc input → addresses, as a MailError the UI and the Agent can show. */
export function addressesOf(input: string | readonly string[] | null | undefined, field: string, required = false): string[] {
  try {
    const list = parseAddressList(input);
    if (required && list.length === 0) throw new MailError(`Add at least one address in ${field}.`);
    return list;
  } catch (error) {
    if (error instanceof AddressError) throw new MailError(`${field}: ${error.message}`);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Reminders: settings and the webhook
// ---------------------------------------------------------------------------

export interface MailboxSettings {
  /** Where new-mail reminders go, or null. */
  notify: string | null;
  /** The saved signature, or null (none yet). */
  signature: string | null;
}

/** e2e test mode keeps settings in memory, like the fixture mailbox. */
const e2eSettings: Record<string, MailboxSettings> = {
  "info@yasrise.run": { notify: "owner@example.com", signature: null },
};

/** Each inbox's settings (address → reminder address and signature). */
export async function getMailSettings(): Promise<Record<string, MailboxSettings>> {
  if (await isE2ERequest()) return structuredClone(e2eSettings);
  const { data, error } = await createAdminClient().from("mail_settings").select("inbox, notify_email, signature");
  if (error) throw new MailError(error.message);
  return Object.fromEntries((data ?? []).map((r) => [r.inbox, { notify: r.notify_email, signature: r.signature }]));
}

/** The mailbox's saved signature, or null. */
export async function signatureFor(inbox: string): Promise<string | null> {
  const settings = await getMailSettings();
  return settings[inbox]?.signature?.trim() || null;
}

export async function setSignature(inbox: string, signature: string | null, userId: string): Promise<void> {
  const value = signature?.replace(/\r\n?/g, "\n").trim() || null;
  if (value && value.length > SIGNATURE_MAX) throw new MailError(`A signature can be ${SIGNATURE_MAX} characters at most.`);
  if (await isE2ERequest()) {
    e2eSettings[inbox] = { notify: e2eSettings[inbox]?.notify ?? null, signature: value };
    return;
  }
  const { error } = await createAdminClient()
    .from("mail_settings")
    .upsert({ inbox, signature: value, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw new MailError(error.message);
}

export async function setNotifyEmail(inbox: string, notify: string | null, userId: string): Promise<void> {
  const value = notify?.trim() ? addressesOf(notify, "Reminder address", true) : [];
  if (value.length > 1) throw new MailError("Reminders go to one address.");
  const { error } = await createAdminClient()
    .from("mail_settings")
    .upsert({ inbox, notify_email: value[0] ?? null, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw new MailError(error.message);
}

export const WEBHOOK_PATH = "/api/mail/webhook";
const WEBHOOK_EVENTS = ["inbox.email.received"] as const;

let secretCache: { at: number; secrets: string[] } | null = null;

/** Signing secrets of the Resend webhooks that point at this app's endpoint. */
export async function webhookSecrets(force = false): Promise<string[]> {
  if (!force && secretCache && Date.now() - secretCache.at < 10 * 60_000) return secretCache.secrets;
  const resend = client();
  const list = unwrap(await resend.webhooks.list({ limit: 100 }), "List webhooks");
  const ours = list.data.filter((w) => w.status === "enabled" && new URL(w.endpoint).pathname === WEBHOOK_PATH);
  const secrets: string[] = [];
  for (const w of ours) {
    const one = await resend.webhooks.get(w.id);
    if (one.data?.signing_secret) secrets.push(one.data.signing_secret);
  }
  secretCache = { at: Date.now(), secrets };
  return secrets;
}

export type MailWebhookEvent = {
  type: string;
  data?: { inbox_id?: string; thread_id?: string; email_id?: string; email?: { direction?: string } };
};

/**
 * The verified event of a webhook request, or null when no secret of ours
 * signed it. Secrets are re-read once when none matches (a new webhook).
 */
export async function verifyWebhook(
  payload: string,
  headers: { id: string; timestamp: string; signature: string },
): Promise<MailWebhookEvent | null> {
  const resend = client();
  for (const force of [false, true]) {
    for (const secret of await webhookSecrets(force)) {
      try {
        return resend.webhooks.verify({ payload, headers, webhookSecret: secret }) as unknown as MailWebhookEvent;
      } catch {
        // not this secret
      }
    }
    if (secretCache && Date.now() - secretCache.at < 5_000) break; // just refreshed
  }
  return null;
}

/** Whether Resend posts new mail to `origin`'s webhook. */
export async function webhookStatus(origin: string): Promise<{ connected: boolean; endpoint: string }> {
  const endpoint = `${origin}${WEBHOOK_PATH}`;
  if (await isE2ERequest()) return { connected: true, endpoint };
  const list = unwrap(await client().webhooks.list({ limit: 100 }), "List webhooks");
  const connected = list.data.some(
    (w) => w.endpoint === endpoint && w.status === "enabled" && (w.events ?? []).includes("inbox.email.received"),
  );
  return { connected, endpoint };
}

/** Points Resend's new-mail webhook at `origin` (creates it once). */
export async function connectWebhook(origin: string): Promise<{ created: boolean; endpoint: string }> {
  const status = await webhookStatus(origin);
  if (status.connected) return { created: false, endpoint: status.endpoint };
  unwrap(await client().webhooks.create({ endpoint: status.endpoint, events: [...WEBHOOK_EVENTS] }), "Create the webhook");
  secretCache = null;
  return { created: true, endpoint: status.endpoint };
}

const REMINDER_FROM = "YRC Mailbox <mailbox@mail.yasrise.run>";

/**
 * The "you have new email" reminder for one received email: once per email
 * (`mail_notifications`), only when its inbox has a notify address, never
 * for spam or for mail one of our own inboxes sent.
 */
export async function remindAboutEmail(input: {
  inboxId: string;
  threadId: string;
  emailId: string;
  origin: string;
}): Promise<"sent" | "skipped"> {
  const service = resendMail;
  const mailbox = (await service.listMailboxes()).find((m) => m.id === input.inboxId);
  if (!mailbox) return "skipped";
  const settings = await getMailSettings();
  const notify = settings[mailbox.address]?.notify;
  if (!notify) return "skipped";

  const thread = await service.getThread(mailbox.address, input.threadId);
  if (thread.folder === "spam" || thread.folder === "trash") return "skipped";
  const email = thread.messages.find((m) => m.id === input.emailId);
  if (!email || email.direction !== "inbound") return "skipped";
  const ours = new Set((await service.listMailboxes()).map((m) => m.address));
  if (parseAddressList(email.from).some((a) => ours.has(a))) return "skipped";

  const admin = createAdminClient();
  const { error: claimError } = await admin
    .from("mail_notifications")
    .insert({ email_id: input.emailId, inbox: mailbox.address });
  if (claimError) {
    if (claimError.code === "23505") return "skipped"; // already reminded (a webhook retry)
    throw new MailError(claimError.message);
  }

  const link = `${input.origin}/admin/mail?box=${encodeURIComponent(mailbox.address.split("@")[0])}&thread=${input.threadId}`;
  const preview = snippet(email.text ?? "", 280);
  const files = email.attachments.length ? `\n${email.attachments.length} attachment(s)` : "";
  const text = [
    `New email to ${mailbox.address}`,
    "",
    `From: ${email.from}`,
    `Subject: ${email.subject || "(no subject)"}`,
    preview ? `\n${preview}${files}` : files,
    "",
    `Read and reply in the dashboard: ${link}`,
  ].join("\n");
  const res = await client().emails.send(
    {
      from: REMINDER_FROM,
      to: notify,
      subject: `New email to ${mailbox.address.split("@")[0]}@: ${email.subject || "(no subject)"}`.slice(0, 200),
      text,
      html: textToHtml(text),
    },
    { idempotencyKey: `mail-reminder/${input.emailId}` },
  );
  if (res.error) {
    // Let Resend retry the webhook: release the claim.
    await admin.from("mail_notifications").delete().eq("email_id", input.emailId);
    throw new MailError(`Reminder failed: ${res.error.message}`);
  }
  return "sent";
}
