"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import {
  Archive,
  ArrowLeft,
  Bell,
  Forward,
  Image as ImageIcon,
  Inbox,
  MailOpen,
  Paperclip,
  PenSquare,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Signature,
  Trash2,
  Undo2,
} from "lucide-react";

import { ActionForm, SubmitButton, useRunAction } from "@/components/admin-action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  connectMailWebhookAction,
  deleteThreadAction,
  forwardMailAction,
  markThreadAction,
  moveThreadAction,
  replyMailAction,
  saveNotifyAction,
  saveSignatureAction,
  sendMailAction,
} from "@/lib/actions/mail";
import type { MailMessage, MailThread, Mailbox, ThreadSummary } from "@/lib/mail";
import {
  FOLDER_LABELS,
  MAIL_FOLDERS,
  MAX_MAIL_FILES_BYTES,
  SIGNATURE_MAX,
  addressLabel,
  defaultSignature,
  emailDocument,
  fileSize,
  hasRemoteImages,
  mailDate,
  signatureHtml,
  type MailFolder,
} from "@/lib/mail-format";
import { cn } from "@/lib/utils";

/*
 * /admin/mail: the owner's mailboxes (Resend Inboxes, src/lib/mail.ts).
 * Mailbox, folder, search and the open conversation live in the URL, so
 * every view is a link. Phones show the list or the open conversation;
 * desktop shows both side by side.
 */

const fieldClass =
  "border-input bg-background ring-ring/24 focus-visible:border-ring w-full rounded-lg border px-2.5 py-2 text-sm outline-none focus-visible:ring-2";
const labelClass = "text-caption font-medium";
const linkClass = "flex min-h-11 items-center md:min-h-0";

function local(address: string) {
  return address.split("@")[0];
}

function href(address: string, opts: { folder?: MailFolder; thread?: string; q?: string; compose?: boolean } = {}) {
  const p = new URLSearchParams({ box: local(address) });
  if (opts.folder && opts.folder !== "inbox") p.set("folder", opts.folder);
  if (opts.q) p.set("q", opts.q);
  if (opts.thread) p.set("thread", opts.thread);
  if (opts.compose) p.set("compose", "1");
  return `/admin/mail?${p}`;
}

export function AdminMail({
  mailboxes,
  loadError,
  address,
  folder,
  query,
  threads,
  hasMore,
  thread,
  threadError,
  compose,
  notify,
  signature,
  webhook,
}: {
  mailboxes: Mailbox[];
  loadError: string | null;
  address: string | null;
  folder: MailFolder;
  query: string;
  threads: ThreadSummary[];
  hasMore: boolean;
  thread: MailThread | null;
  threadError: string | null;
  compose: boolean;
  notify: string | null;
  /** The mailbox's saved signature, or null. */
  signature: string | null;
  webhook: { connected: boolean; endpoint: string } | null;
}) {
  const detailOpen = Boolean(thread || threadError || compose);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-h2">Mail</h1>
        {address && (
          <Button render={<Link href={href(address, { folder, compose: true })} />} nativeButton={false} className="sm:w-fit">
            <PenSquare /> New email
          </Button>
        )}
      </div>

      {mailboxes.length > 0 && (
        <nav aria-label="Mailboxes" className="flex flex-wrap gap-2">
          {mailboxes.map((m) => (
            <Link
              key={m.id}
              href={href(m.address)}
              aria-current={m.address === address ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-full border px-3 text-body-small font-medium [overflow-wrap:anywhere] md:min-h-9",
                m.address === address ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
              )}
            >
              {m.address}
              {m.unread > 0 && (
                <span className="rounded-full bg-yrc-accent px-1.5 text-caption font-bold text-yrc-accent-foreground">{m.unread}</span>
              )}
            </Link>
          ))}
        </nav>
      )}

      {loadError && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-body-small text-destructive">
          {loadError}
        </p>
      )}

      {address && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className={cn("flex min-w-0 flex-col gap-3", detailOpen && "hidden lg:flex")}>
            <nav aria-label="Folders" className="flex flex-wrap gap-1">
              {MAIL_FOLDERS.map((f) => (
                <Link
                  key={f}
                  href={href(address, { folder: f })}
                  aria-current={f === folder ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center rounded-lg px-3 text-body-small font-medium md:min-h-8",
                    f === folder ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {FOLDER_LABELS[f]}
                </Link>
              ))}
            </nav>
            <form action="/admin/mail" className="flex gap-2" role="search">
              <input type="hidden" name="box" value={local(address)} />
              {folder !== "inbox" && <input type="hidden" name="folder" value={folder} />}
              <Input name="q" type="search" defaultValue={query} placeholder={`Search ${FOLDER_LABELS[folder]}`} aria-label="Search mail" />
              <Button type="submit" variant="outline" size="icon" aria-label="Search">
                <Search />
              </Button>
            </form>
            <ThreadList address={address} folder={folder} query={query} threads={threads} openId={thread?.id ?? null} />
            {hasMore && <p className="text-caption text-muted-foreground">Showing the newest 50. Search to find older mail.</p>}
            <SignatureSettings key={address} address={address} signature={signature} />
            <ReminderSettings address={address} notify={notify} webhook={webhook} />
          </div>

          <div className={cn("min-w-0", !detailOpen && "hidden lg:block")}>
            {compose ? (
              <Compose
                address={address}
                folder={folder}
                fromName={mailboxes.find((m) => m.address === address)?.fromName ?? ""}
                signature={signature}
              />
            ) : thread ? (
              <ThreadView key={thread.id} address={address} folder={folder} thread={thread} signature={signature} />
            ) : threadError ? (
              <Card>
                <CardContent className="flex flex-col gap-3 text-body-small">
                  <BackLink address={address} folder={folder} />
                  <p role="alert" className="text-destructive">{threadError}</p>
                </CardContent>
              </Card>
            ) : (
              <Card className="hidden lg:block">
                <CardContent className="flex flex-col items-center gap-2 py-16 text-center text-body-small text-muted-foreground">
                  <Inbox className="size-8" aria-hidden="true" />
                  Pick a conversation, or write a new email.
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ThreadList({
  address,
  folder,
  query,
  threads,
  openId,
}: {
  address: string;
  folder: MailFolder;
  query: string;
  threads: ThreadSummary[];
  openId: string | null;
}) {
  if (threads.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-body-small text-muted-foreground">
        {query ? `Nothing in ${FOLDER_LABELS[folder]} matches "${query}".` : `${FOLDER_LABELS[folder]} is empty.`}
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-background" aria-label={`${FOLDER_LABELS[folder]} conversations`}>
      {threads.map((t) => {
        const who = folder === "sent" ? `To ${t.to.map(addressLabel).join(", ")}` : addressLabel(t.from);
        return (
          <li key={t.id}>
            <Link
              href={href(address, { folder, q: query || undefined, thread: t.id })}
              aria-current={t.id === openId ? "true" : undefined}
              className={cn(
                "flex flex-col gap-0.5 px-3 py-2.5 hover:bg-muted",
                t.id === openId && "bg-muted",
                !t.read && "border-l-4 border-l-yrc-accent pl-2",
              )}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className={cn("min-w-0 truncate text-body-small", !t.read && "font-bold")}>{who || "(unknown sender)"}</span>
                <span className="shrink-0 text-caption text-muted-foreground">{mailDate(t.receivedAt)}</span>
              </span>
              <span className={cn("flex items-center gap-1 text-body-small [overflow-wrap:anywhere]", !t.read ? "font-semibold" : "text-muted-foreground")}>
                {t.subject || "(no subject)"}
                {t.emailCount > 1 && <span className="text-caption text-muted-foreground">({t.emailCount})</span>}
                {t.hasAttachment && <Paperclip className="size-3.5 shrink-0" aria-label="Has attachments" />}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function BackLink({ address, folder }: { address: string; folder: MailFolder }) {
  return (
    <Link href={href(address, { folder })} className={cn(linkClass, "w-fit gap-1.5 text-body-small font-medium lg:hidden")}>
      <ArrowLeft className="size-4" /> {FOLDER_LABELS[folder]}
    </Link>
  );
}

function ThreadView({
  address,
  folder,
  thread,
  signature,
}: {
  address: string;
  folder: MailFolder;
  thread: MailThread;
  signature: string | null;
}) {
  const router = useRouter();
  const run = useRunAction();
  const [pending, startTransition] = useTransition();
  const marked = useRef(false);

  // Opening an unread conversation marks it read (quietly).
  useEffect(() => {
    if (thread.read || marked.current) return;
    marked.current = true;
    void markThreadAction(address, thread.id, true).then((r) => r.ok && router.refresh());
  }, [address, thread.id, thread.read, router]);

  const act = (call: () => Promise<Awaited<ReturnType<typeof moveThreadAction>>>, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return;
    startTransition(async () => {
      await run(call);
    });
  };

  const lastInbound = [...thread.messages].reverse().find((m) => m.direction === "inbound");
  const replyTo = lastInbound ?? thread.messages[thread.messages.length - 1];

  return (
    <div className="flex flex-col gap-4">
      <BackLink address={address} folder={folder} />
      <div className="flex flex-col gap-3">
        <h2 className="text-h3 [overflow-wrap:anywhere]">{thread.subject || "(no subject)"}</h2>
        <div className="flex flex-wrap gap-2" aria-label="Conversation actions">
          {thread.folder !== "archive" && thread.folder !== "sent" && (
            <Button variant="outline" size="sm" disabled={pending} onClick={() => act(() => moveThreadAction(address, thread.id, "archive"))}>
              <Archive /> Archive
            </Button>
          )}
          {thread.folder !== "inbox" && thread.folder !== "sent" && (
            <Button variant="outline" size="sm" disabled={pending} onClick={() => act(() => moveThreadAction(address, thread.id, "inbox"))}>
              <Undo2 /> Move to Inbox
            </Button>
          )}
          {thread.folder === "inbox" && (
            <Button variant="outline" size="sm" disabled={pending} onClick={() => act(() => moveThreadAction(address, thread.id, "spam"))}>
              <ShieldAlert /> Spam
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={pending} onClick={() => act(() => markThreadAction(address, thread.id, false))}>
            <MailOpen /> Mark unread
          </Button>
          {thread.folder === "trash" ? (
            <Button
              variant="destructive"
              size="sm"
              disabled={pending}
              onClick={() => act(() => deleteThreadAction(address, thread.id), "Delete this conversation for good?")}
            >
              <Trash2 /> Delete forever
            </Button>
          ) : (
            <Button variant="destructive" size="sm" disabled={pending} onClick={() => act(() => moveThreadAction(address, thread.id, "trash"))}>
              <Trash2 /> Trash
            </Button>
          )}
        </div>
      </div>

      <ol className="flex flex-col gap-3">
        {thread.messages.map((m, i) => (
          <li key={m.id}>
            <MessageCard message={m} defaultOpen={i === thread.messages.length - 1 || !m.read} />
          </li>
        ))}
      </ol>

      {replyTo && <ReplyBox address={address} thread={thread} message={replyTo} signature={signature} />}
    </div>
  );
}

function MessageCard({ message, defaultOpen }: { message: MailMessage; defaultOpen: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-xl border bg-background">
      <summary className="flex min-h-11 cursor-pointer list-none flex-col gap-0.5 px-3 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <span className="min-w-0 text-body-small">
          <span className="font-semibold [overflow-wrap:anywhere]">{message.from}</span>
          <span className="block text-caption text-muted-foreground [overflow-wrap:anywhere]">
            to {message.to.join(", ")}
            {message.cc.length > 0 && ` · cc ${message.cc.join(", ")}`}
          </span>
        </span>
        <span className="shrink-0 text-caption text-muted-foreground">
          {new Date(message.receivedAt).toLocaleString("en-GB", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" })}
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t px-3 py-3">
        <EmailBody message={message} />
        {message.attachments.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Attachments">
            {message.attachments.map((a) => (
              <li key={a.id}>
                <a
                  href={`/admin/mail/attachment?email=${encodeURIComponent(message.id)}&id=${encodeURIComponent(a.id)}`}
                  target="_blank"
                  rel="noopener"
                  className="flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-body-small hover:bg-muted md:min-h-9"
                >
                  <Paperclip className="size-4 shrink-0" />
                  <span className="[overflow-wrap:anywhere]">{a.filename}</span>
                  {a.size ? <span className="text-caption text-muted-foreground">{fileSize(a.size)}</span> : null}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/**
 * An email's HTML in a sandboxed iframe (no scripts; its CSP blocks remote
 * loads until the admin asks for images), or its text.
 */
function EmailBody({ message }: { message: MailMessage }) {
  const [showImages, setShowImages] = useState(false);
  const [height, setHeight] = useState(160);
  const frame = useRef<HTMLIFrameElement>(null);

  if (!message.html) {
    return <div className="text-body-small whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text || "(empty message)"}</div>;
  }
  const remote = hasRemoteImages(message.html);
  return (
    <div className="flex flex-col gap-2">
      {remote && !showImages && (
        <Button variant="outline" size="sm" className="w-fit" onClick={() => setShowImages(true)}>
          <ImageIcon /> Show images
        </Button>
      )}
      <iframe
        ref={frame}
        title={`Email from ${addressLabel(message.from)}`}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={emailDocument(message.html, { showImages })}
        className="w-full rounded-lg bg-white"
        style={{ height }}
        onLoad={() => {
          const doc = frame.current?.contentDocument;
          if (doc) setHeight(Math.min(Math.max(doc.documentElement.scrollHeight + 8, 80), 4000));
        }}
      />
    </div>
  );
}

function FilesField({ id }: { id: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={cn(labelClass, "flex items-center gap-1.5")}>
        <Paperclip className="size-3.5" /> Attachments (4 MB together)
      </label>
      <input
        id={id}
        name="files"
        type="file"
        multiple
        className="text-body-small file:mr-3 file:min-h-11 file:rounded-lg file:border file:bg-background file:px-3 file:text-body-small md:file:min-h-8"
        onChange={(e) => {
          const total = [...(e.currentTarget.files ?? [])].reduce((s, f) => s + f.size, 0);
          if (total > MAX_MAIL_FILES_BYTES) {
            setError(`These files are ${fileSize(total)}; 4 MB together at most.`);
            e.currentTarget.value = "";
          } else setError(null);
        }}
      />
      {error && <p role="alert" className="text-caption text-destructive">{error}</p>}
    </div>
  );
}

function ReplyBox({
  address,
  thread,
  message,
  signature,
}: {
  address: string;
  thread: MailThread;
  message: MailMessage;
  signature: string | null;
}) {
  const [mode, setMode] = useState<"reply" | "forward">("reply");
  const replyAll = message.to.length + message.cc.length > 1;
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex gap-2" role="group" aria-label="Answer">
          <Button variant={mode === "reply" ? "default" : "outline"} size="sm" onClick={() => setMode("reply")}>
            <Reply /> Reply
          </Button>
          <Button variant={mode === "forward" ? "default" : "outline"} size="sm" onClick={() => setMode("forward")}>
            <Forward /> Forward
          </Button>
        </div>
        {mode === "reply" ? (
          <ActionForm action={replyMailAction.bind(null, address, thread.id, message.id)} resetOnSuccess className="flex flex-col gap-3">
            <p className="text-caption text-muted-foreground [overflow-wrap:anywhere]">
              From {address} to {message.direction === "inbound" ? (message.replyTo[0] ?? message.from) : message.to.join(", ")}
            </p>
            <label className="sr-only" htmlFor="reply-body">Your reply</label>
            <textarea id="reply-body" name="body" rows={6} required className={fieldClass} placeholder="Write your reply…" />
            {replyAll && (
              <label className="flex min-h-11 items-center gap-2 text-body-small md:min-h-0">
                <input type="checkbox" name="replyAll" className="size-4" /> Reply to everyone on the email
              </label>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor="reply-cc" className={labelClass}>Cc</label>
              <Input id="reply-cc" name="cc" placeholder="Optional, comma separated" />
            </div>
            <FilesField id="reply-files" />
            <SignatureToggle id="reply-signature" signature={signature} />
            <SubmitButton icon={<Send />} className="w-fit">Send reply</SubmitButton>
          </ActionForm>
        ) : (
          <ActionForm action={forwardMailAction.bind(null, address, thread.id, message.id)} resetOnSuccess className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="fwd-to" className={labelClass}>To</label>
              <Input id="fwd-to" name="to" required placeholder="name@example.com" />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fwd-body" className={labelClass}>Note (optional)</label>
              <textarea id="fwd-body" name="body" rows={3} className={fieldClass} />
            </div>
            <p className="text-caption text-muted-foreground">The email and its attachments go along.</p>
            <SignatureToggle id="fwd-signature" signature={signature} />
            <SubmitButton icon={<Forward />} className="w-fit">Forward</SubmitButton>
          </ActionForm>
        )}
      </CardContent>
    </Card>
  );
}

function Compose({
  address,
  folder,
  fromName,
  signature,
}: {
  address: string;
  folder: MailFolder;
  fromName: string;
  signature: string | null;
}) {
  const [showCc, setShowCc] = useState(false);
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <BackLink address={address} folder={folder} />
        <h2 className="text-h3">New email</h2>
        <ActionForm action={sendMailAction.bind(null, address)} className="flex flex-col gap-3">
          <p className="text-caption text-muted-foreground [overflow-wrap:anywhere]">
            From {fromName ? `${fromName} <${address}>` : address}
          </p>
          <Field id="compose-to" label="To" name="to" required placeholder="name@example.com, …" />
          {showCc ? (
            <>
              <Field id="compose-cc" label="Cc" name="cc" />
              <Field id="compose-bcc" label="Bcc" name="bcc" />
            </>
          ) : (
            <Button variant="ghost" size="sm" className="w-fit" onClick={() => setShowCc(true)}>
              Add Cc / Bcc
            </Button>
          )}
          <Field id="compose-subject" label="Subject" name="subject" required />
          <div className="flex flex-col gap-1">
            <label htmlFor="compose-body" className={labelClass}>Message</label>
            <textarea id="compose-body" name="body" rows={10} required className={fieldClass} />
          </div>
          <FilesField id="compose-files" />
          <SignatureToggle id="compose-signature" signature={signature} />
          <SubmitButton icon={<Send />} className="w-fit">Send</SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  );
}

function Field({ id, label, ...props }: { id: string; label: ReactNode } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>{label}</label>
      <Input id={id} {...props} />
    </div>
  );
}

/**
 * "Add signature" under a message: ticked by default once the mailbox has a
 * signature, so it's one click to leave it off for a single email.
 */
function SignatureToggle({ id, signature }: { id: string; signature: string | null }) {
  if (!signature) {
    return <p className="text-caption text-muted-foreground">No signature yet: set one under &ldquo;Signature&rdquo;.</p>;
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex min-h-11 w-fit items-center gap-2 text-body-small md:min-h-0">
        <input id={id} type="checkbox" name="signature" defaultChecked className="size-4" /> Add signature
      </label>
      <p className="text-caption text-muted-foreground [overflow-wrap:anywhere]">
        {signature.split("\n").filter((l) => l.trim()).slice(0, 2).join(" · ")}
      </p>
    </div>
  );
}

/**
 * The mailbox's signature: plain text, the first line is the name. Until
 * one is saved the field offers a YRC template (defaultSignature); the
 * preview is the HTML block recipients see (signatureHtml, all text
 * escaped).
 */
function SignatureSettings({ address, signature }: { address: string; signature: string | null }) {
  const [value, setValue] = useState(signature ?? defaultSignature(address));
  return (
    <details className="rounded-xl border bg-background">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-body-small font-medium md:min-h-9">
        <Signature className="size-4" /> Signature
        <span className="text-caption font-normal text-muted-foreground">{signature ? "on" : "not set"}</span>
      </summary>
      <div className="flex flex-col gap-3 border-t p-3">
        <ActionForm action={saveSignatureAction.bind(null, address)} className="flex flex-col gap-2">
          <label htmlFor="signature-text" className={labelClass}>
            Added under emails from {address} when &ldquo;Add signature&rdquo; is ticked. The first line is the name.
          </label>
          <textarea
            id="signature-text"
            name="signature"
            rows={7}
            maxLength={SIGNATURE_MAX}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className={fieldClass}
          />
          {!signature && (
            <p className="text-caption text-muted-foreground">A suggestion to start from. Edit it, then save to use it.</p>
          )}
          {value.trim() && (
            <div className="overflow-x-auto rounded-lg border bg-white p-3" aria-label="Signature preview">
              {/* signatureHtml escapes every line; only its own tags remain. */}
              <div dangerouslySetInnerHTML={{ __html: signatureHtml(value) }} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <SubmitButton size="sm" className="w-fit">Save signature</SubmitButton>
            {signature && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setValue("")}>
                Clear
              </Button>
            )}
          </div>
        </ActionForm>
      </div>
    </details>
  );
}

function ReminderSettings({
  address,
  notify,
  webhook,
}: {
  address: string;
  notify: string | null;
  webhook: { connected: boolean; endpoint: string } | null;
}) {
  const run = useRunAction();
  const [pending, startTransition] = useTransition();
  return (
    <details className="rounded-xl border bg-background">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-body-small font-medium md:min-h-9">
        <Bell className="size-4" /> New-mail reminders
        <span className="text-caption font-normal text-muted-foreground">{notify ? "on" : "off"}</span>
      </summary>
      <div className="flex flex-col gap-3 border-t p-3">
        <ActionForm action={saveNotifyAction.bind(null, address)} className="flex flex-col gap-2">
          <label htmlFor="notify" className={labelClass}>
            When {address} gets an email, send a short reminder to
          </label>
          <Input id="notify" name="notify" type="email" defaultValue={notify ?? ""} placeholder="Leave empty for no reminders" />
          <SubmitButton size="sm" className="w-fit">Save</SubmitButton>
        </ActionForm>
        {webhook && !webhook.connected && (
          <div className="flex flex-col gap-2 text-caption text-muted-foreground">
            <p>Resend doesn&apos;t tell this site about new mail yet, so no reminders go out.</p>
            <Button
              size="sm"
              variant="outline"
              className="w-fit"
              disabled={pending}
              onClick={() => startTransition(async () => void (await run(() => connectMailWebhookAction())))}
            >
              Connect reminders
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}
