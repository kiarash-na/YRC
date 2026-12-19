"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import {
  ArrowUp,
  Check,
  CircleAlert,
  CircleHelp,
  FileText,
  LoaderCircle,
  Mic,
  Paperclip,
  RotateCcw,
  Route,
  Sparkles,
  Square,
  Wrench,
  X,
} from "lucide-react";

import { ChangePreviewCard, MediaThumb } from "@/components/admin-agent-preview";
import { useImageKitUpload } from "@/components/admin-media-upload";
import { clock, transcribeAudio, useVoiceNote } from "@/components/admin-voice-note";
import { Button } from "@/components/ui/button";
import {
  agentTurn,
  readAgentDocument,
  uploadAgentRoute,
  type AgentMessage,
  type PendingCall,
} from "@/lib/actions/agent";
import {
  MAX_DOCUMENT_UPLOAD_BYTES,
  composeMessage,
  fileKind,
  parseMessage,
  safeFileName,
  type AgentAttachment,
} from "@/lib/agent/attachments";
import { AGENT_MODELS, AUTO_MODEL, DEFAULT_AGENT_MODEL, agentModelLabel, isAgentModelChoice } from "@/lib/agent/models";
import { ANSWER_LOST, DECLINED, NOT_RUN_NOTES } from "@/lib/agent/notes";
import { MEDIA_FOLDERS } from "@/lib/media-folders";
import { cn } from "@/lib/utils";

type Message = AgentMessage;
/** The parts this UI renders; other part kinds (reasoning, files) are skipped. */
type Block =
  | { type: "text"; text: string }
  | { type: "tool-call"; toolCallId: string; toolName: string }
  | { type: "tool-result"; toolCallId: string; output: { type: string; value?: unknown } }
  | { type: "other" };

const MODEL_STORAGE_KEY = "yrc-agent-model";
/** Documents' text in one message, at most (each is cut at 40,000 on the server). */
const MAX_DOCUMENTS = 5;

const SUGGESTIONS = [
  "What's coming up in the next two weeks?",
  "Check the next event page for mistakes and fix them",
  "Who registered for the next event?",
  "Duplicate the last social run to next Saturday",
  "Draft a newsletter about our upcoming events",
  "Show newsletter stats for the last 7 days",
];

function blocks(message: Message): Block[] {
  if (typeof message.content === "string") return [{ type: "text", text: message.content }];
  return (message.content as { type: string }[]).map((part) =>
    part.type === "text" || part.type === "tool-call" || part.type === "tool-result"
      ? (part as Block)
      : { type: "other" },
  );
}

/** **bold** and site-relative paths (/events/x, /admin/y) → links. */
function richText(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|(?<![\w.])\/(?:events|admin|profile|journal)[\w\-/]*)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("/")) {
      return (
        <Link key={i} href={part} className="underline underline-offset-2" target="_blank">
          {part}
        </Link>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function toolLabel(name: string) {
  return name.replaceAll("_", " ");
}

const fileName = (a: AgentAttachment) => (a.kind === "document" ? a.path : a.path.split("/").pop());

/** Appends a block of text to the composer's draft. */
const appended = (draft: string, text: string) => `${draft.trimEnd()}${draft.trim() ? "\n\n" : ""}${text}`;

/** Thumbnails of the files a message lists (or the composer holds). */
function AttachmentList({ items, onRemove }: { items: AgentAttachment[]; onRemove?: (index: number) => void }) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Attached files">
      {items.map((a, i) => (
        <li key={`${a.path}-${i}`} className="relative">
          {a.kind === "route" ? (
            <span className="flex h-16 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-caption">
              <Route className="size-4" aria-hidden="true" /> GPX{a.km ? ` · ${a.km} km` : ""}
            </span>
          ) : a.kind === "document" ? (
            <details className="group h-16 max-w-56 rounded-md border border-border bg-background px-2.5 py-2 text-caption open:h-auto open:max-w-full">
              <summary className="flex cursor-pointer list-none items-center gap-1.5">
                <FileText className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate font-medium">{a.path}</span>
              </summary>
              <span className="text-muted-foreground group-open:hidden">
                {a.pages ? `${a.pages} page${a.pages === 1 ? "" : "s"} · ` : ""}
                {a.text.length.toLocaleString("en")} characters{a.truncated ? " (cut)" : ""}
              </span>
              <pre className="mt-2 max-h-60 overflow-auto font-sans whitespace-pre-wrap break-words text-muted-foreground">
                {a.text}
              </pre>
            </details>
          ) : (
            <MediaThumb
              item={a.kind === "video" ? { src: a.path, type: "video", poster: a.poster } : { src: a.path, type: "image" }}
              className="size-16"
              alt={`${a.kind === "video" ? "Video" : "Photo"} ${fileName(a)}`}
            />
          )}
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Remove ${fileName(a)}`}
              className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border border-border bg-background shadow-sm after:absolute after:-inset-2.5 after:content-['']"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function AgentChat({ configured }: { configured: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState<PendingCall[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [queue, setQueue] = useState<{ done: number; total: number; name: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, startTransition] = useTransition();
  const [modelId, setModelId] = useState(DEFAULT_AGENT_MODEL);
  /** The model that answered last, and why when Auto picked it. */
  const [ranOn, setRanOn] = useState<{ model: string; routed?: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const media = useImageKitUpload(MEDIA_FOLDERS.agentUploads);
  const uploading = queue !== null;
  const voice = useVoiceNote({
    onText: (text) => setDraft((d) => appended(d, text)),
    onError: (message) => setFileError(message),
  });

  /**
   * Files dropped, pasted or picked: photos and videos go to ImageKit (a
   * video's poster too), a GPX to the route bucket, PDFs, Word and text
   * files are read on the server (their text goes with the message), and
   * audio is transcribed into the composer. One at a time, so the admin sees
   * each file's progress.
   */
  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    if (uploading) {
      setFileError("Wait for the files being attached to finish, then add more.");
      return;
    }
    setFileError(null);
    media.clearError();
    const problems: string[] = [];
    const added = { documents: 0 };
    for (const [i, file] of files.entries()) {
      setQueue({ done: i, total: files.length, name: file.name });
      const kind = fileKind(file);
      if (kind === "route") {
        const data = new FormData();
        data.set("file", file);
        try {
          const result = await uploadAgentRoute(data);
          if (result.ok) setAttachments((list) => [...list, { kind: "route", path: result.path, ...(result.km ? { km: result.km } : {}) }]);
          else problems.push(`${file.name}: ${result.error}`);
        } catch {
          problems.push(`${file.name}: the upload failed. Try again.`);
        }
      } else if (kind === "document") {
        if (file.size > MAX_DOCUMENT_UPLOAD_BYTES) {
          problems.push(`${file.name}: over 4 MB. Paste its text, or share it as a Google Docs link`);
        } else if (attachments.filter((a) => a.kind === "document").length + added.documents >= MAX_DOCUMENTS) {
          problems.push(`${file.name}: at most ${MAX_DOCUMENTS} documents per message`);
        } else {
          const data = new FormData();
          data.set("file", file);
          try {
            const result = await readAgentDocument(data);
            if (result.ok) {
              added.documents++;
              setAttachments((list) => [
                ...list,
                {
                  kind: "document",
                  path: result.name,
                  text: result.text,
                  ...(result.pages ? { pages: result.pages } : {}),
                  ...(result.truncated ? { truncated: true } : {}),
                },
              ]);
            } else problems.push(result.error);
          } catch {
            problems.push(`${file.name}: it couldn't be read (the connection dropped). Try again.`);
          }
        }
      } else if (kind === "audio") {
        const result = await transcribeAudio(file);
        if (result.ok) setDraft((d) => appended(d, `Voice note (${file.name}):\n${result.text}`));
        else problems.push(`${file.name}: ${result.error}`);
      } else if (kind === "media") {
        const result = await media.uploadMedia(file, safeFileName(file.name));
        if (!result) problems.push(file.name);
        else {
          const size = result.width && result.height ? { width: result.width, height: result.height } : {};
          setAttachments((list) => [
            ...list,
            result.type === "video"
              ? { kind: "video", path: result.path, ...(result.poster ? { poster: result.poster } : {}), ...size }
              : { kind: "image", path: result.path, ...size },
          ]);
        }
      } else {
        problems.push(`${file.name}: drop photos, videos, PDFs, Word (.docx) or text files, audio, or a .gpx route`);
      }
    }
    setQueue(null);
    if (fileRef.current) fileRef.current.value = "";
    if (problems.length) setFileError(`Not attached: ${problems.join("; ")}`);
  }

  // A file dropped beside the chat (or while it can't take files) would open
  // in the tab and lose the chat: the page never lets the browser do that.
  useEffect(() => {
    const keep = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", keep);
    window.addEventListener("drop", keep);
    return () => {
      window.removeEventListener("dragover", keep);
      window.removeEventListener("drop", keep);
    };
  }, []);

  // Remember the admin's model choice in this browser.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(MODEL_STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore after hydration
      if (isAgentModelChoice(saved)) setModelId(saved);
    } catch {
      // storage blocked: keep the default
    }
  }, []);

  function chooseModel(id: string) {
    if (!isAgentModelChoice(id)) return;
    setModelId(id);
    try {
      window.localStorage.setItem(MODEL_STORAGE_KEY, id);
    } catch {
      // storage blocked: the choice lasts for this page only
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending, busy]);

  // tool_use id → outcome, read from the tool_result blocks. "not-run": a
  // change declined or replied to, or one the Agent fixed and asked again
  // (a later call of the same tool), so it doesn't look like a failure.
  // "unknown": confirmed, but the answer was lost.
  const outcomes = new Map<string, "ok" | "error" | "not-run" | "unknown">();
  const calls: { id: string; name: string }[] = [];
  for (const m of messages) {
    for (const b of blocks(m)) {
      if (b.type === "tool-call") calls.push({ id: b.toolCallId, name: b.toolName });
      if (b.type === "tool-result") {
        const failed = b.output.type.startsWith("error");
        const value = failed && typeof b.output.value === "string" ? b.output.value : null;
        const note = value != null && NOT_RUN_NOTES.includes(value);
        outcomes.set(b.toolCallId, value === ANSWER_LOST ? "unknown" : note ? "not-run" : failed ? "error" : "ok");
      }
    }
  }
  calls.forEach((c, i) => {
    if (outcomes.get(c.id) === "error" && calls.slice(i + 1).some((later) => later.name === c.name)) {
      outcomes.set(c.id, "not-run");
    }
  });

  /**
   * One server round. `shown` is what the chat displays meanwhile (e.g. the
   * admin's reply under a pending change); on a failure that never reached
   * the server, the chat goes back to how it was.
   */
  function advance(
    history: Message[],
    {
      approvals,
      reply,
      shown = history,
      unsent,
    }: {
      approvals?: Record<string, boolean>;
      reply?: string;
      shown?: Message[];
      /** What the admin sent, put back in the composer if it never arrived. */
      unsent?: { text: string; attachments: AgentAttachment[] };
    } = {},
  ) {
    const before = { messages, pending };
    setError(null);
    setPending([]);
    setMessages(shown);
    startTransition(async () => {
      try {
        const result = await agentTurn(history, approvals, modelId, reply);
        setRanOn(result.model ? { model: result.model, routed: result.routed } : null);
        setMessages(result.messages);
        if (result.ok) setPending(result.pending);
        else setError(result.error);
      } catch {
        if (approvals && Object.values(approvals).some(Boolean)) {
          // The answer was lost, not necessarily the request: the change may
          // have been saved, so don't offer to confirm it again, and tell the
          // Agent so it checks before proposing it again.
          setMessages([
            ...before.messages,
            {
              role: "tool",
              content: before.pending.map((p) => ({
                type: "tool-result" as const,
                toolCallId: p.id,
                toolName: p.name,
                output: { type: "error-text" as const, value: approvals[p.id] ? ANSWER_LOST : DECLINED },
              })),
            },
          ]);
          setError("The server didn't answer, so the change may or may not have been saved. Check it in the admin before you ask again.");
          return;
        }
        setMessages(before.messages);
        setPending(before.pending);
        if (unsent) {
          setDraft(unsent.text);
          setAttachments(unsent.attachments);
        }
        setError("The server couldn't be reached. Check your connection and try again.");
      }
    });
  }

  function send(text: string) {
    const content = composeMessage(text, attachments);
    if (!content || busy || uploading) return;
    const unsent = { text, attachments };
    setDraft("");
    setAttachments([]);
    setFileError(null);
    media.clearError();
    const userMessage: Message = { role: "user", content };
    if (pending.length > 0) {
      // A reply instead of a decision: the pending changes are declined
      // and the Agent gets this message (usually: revise the draft).
      advance(messages, { reply: content, shown: [...messages, userMessage], unsent });
      return;
    }
    const history: Message[] = [...messages, userMessage];
    advance(history, { unsent });
  }

  function decide(approve: boolean) {
    advance(messages, { approvals: Object.fromEntries(pending.map((p) => [p.id, approve])) });
  }

  function decideOne(id: string, approve: boolean) {
    // Partial decisions: everything not explicitly approved is declined.
    advance(messages, { approvals: Object.fromEntries(pending.map((p) => [p.id, p.id === id ? approve : false])) });
  }

  const empty = messages.length === 0;
  const canType = configured && !busy;

  return (
    <div
      className={cn(
        "relative flex min-h-[70vh] flex-col rounded-xl border border-border bg-card",
        dragging && "ring-2 ring-yrc-accent",
      )}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        // Always taken: a file the browser opened itself would replace the
        // page, and the chat with it.
        e.preventDefault();
        if (canType) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(false);
        if (canType) void addFiles([...e.dataTransfer.files]);
        else if (configured) setFileError("Wait until the Agent has answered, then drop the files again.");
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-foreground" aria-hidden />
          <span className="text-body-small font-semibold">Agent</span>
          <span className="text-caption text-muted-foreground">
            Reads freely · asks before changing anything
          </span>
        </div>
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <label htmlFor="agent-model" className="text-caption text-muted-foreground">
            Model
          </label>
          <select
            id="agent-model"
            value={modelId}
            onChange={(e) => chooseModel(e.target.value)}
            disabled={busy || pending.length > 0}
            className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-caption font-medium outline-none sm:w-72 sm:flex-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
          >
            <option value={AUTO_MODEL}>Auto · Haiku for quick tasks, Sonnet for writing</option>
            {AGENT_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · {m.note}
              </option>
            ))}
          </select>
          {!empty && (
            <Button
              size="xs"
              variant="ghost"
              className="shrink-0"
              disabled={busy || uploading}
              onClick={() => {
                setMessages([]);
                setPending([]);
                setRanOn(null);
                setError(null);
                setAttachments([]);
                setFileError(null);
                media.clearError();
              }}
            >
              <RotateCcw /> New chat
            </Button>
          )}
        </div>
        {ranOn && !empty && (
          <p className="w-full text-caption text-muted-foreground" aria-live="polite" data-testid="agent-ran-on">
            {modelId === AUTO_MODEL ? "Auto picked " : "Answered by "}
            {agentModelLabel(ranOn.model)}
            {ranOn.routed ? ` (${ranOn.routed})` : ""}
          </p>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-6">
        {!configured && (
          <p className="rounded-lg border border-yrc-accent bg-yrc-accent/10 px-4 py-3 text-body-small">
            Set <code>VERCEL_AI_GATEWAY</code> (a Vercel AI Gateway key) in this environment (Vercel / .env.local) to use the Agent.
          </p>
        )}

        {empty && (
          <div className="flex flex-col gap-4">
            <p className="text-body-small text-muted-foreground">
              New event? Paste everything you have and drop in its photos, videos, flyer or GPX route: the Agent drafts
              the event page for you to confirm or change. Or ask in plain words about events, registrations, points,
              admins and the newsletter. Changes always wait for your confirmation.
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  // Only from an empty composer: a chip would send what's in it.
                  disabled={!configured || busy || uploading || draft.trim() !== "" || attachments.length > 0}
                  onClick={() => send(s)}
                  className="min-h-11 rounded-full border border-border px-3 py-1.5 text-left text-caption transition-colors hover:bg-muted disabled:opacity-50 sm:min-h-0"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => {
          if (m.role === "user") {
            const text = blocks(m)
              .map((b) => (b.type === "text" ? b.text : ""))
              .join("\n");
            if (!text) return null;
            const parsed = parseMessage(text);
            return (
              <div key={i} className="ml-auto flex max-w-[85%] flex-col items-end gap-2">
                {parsed.text && (
                  <div className="rounded-2xl bg-foreground px-4 py-2.5 text-body-small break-words whitespace-pre-wrap text-background">
                    {parsed.text}
                  </div>
                )}
                <AttachmentList items={parsed.attachments} />
              </div>
            );
          }
          return (
            <div key={i} className="flex max-w-[92%] flex-col gap-2">
              {blocks(m).map((b, j) => {
                if (b.type === "text" && b.text.trim()) {
                  return (
                    <div key={j} className="text-body-small leading-relaxed break-words whitespace-pre-wrap">
                      {richText(b.text)}
                    </div>
                  );
                }
                if (b.type === "tool-call") {
                  const outcome = outcomes.get(b.toolCallId);
                  return (
                    <span
                      key={j}
                      className={cn(
                        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-caption text-muted-foreground",
                        outcome === "error" ? "border-destructive/40 text-destructive" : "border-border",
                      )}
                      title={outcome === "not-run" ? "Not run" : outcome === "unknown" ? "May have run" : undefined}
                    >
                      {outcome === "ok" ? (
                        <Check className="size-3 text-emerald-600" />
                      ) : outcome === "error" ? (
                        <CircleAlert className="size-3" />
                      ) : outcome === "not-run" ? (
                        <X className="size-3" />
                      ) : outcome === "unknown" ? (
                        <CircleHelp className="size-3" />
                      ) : (
                        <Wrench className="size-3" />
                      )}
                      {toolLabel(b.toolName)}
                    </span>
                  );
                }
                return null;
              })}
            </div>
          );
        })}

        {pending.length > 0 && (
          <div className="flex w-full max-w-xl flex-col gap-3 rounded-xl border border-yrc-accent bg-yrc-accent/10 p-3 sm:p-4">
            <p className="text-caption font-semibold tracking-[0.2em] text-muted-foreground uppercase">
              Confirm {pending.length === 1 ? "this change" : `${pending.length} changes`}
            </p>
            <ul className="flex flex-col gap-4">
              {pending.map((p) => (
                <li key={p.id} className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-body-small font-medium break-words">{p.summary}</span>
                    {pending.length > 1 && (
                      <span className="flex shrink-0 gap-1">
                        <Button size="xs" variant="outline" onClick={() => decideOne(p.id, true)}>
                          Only this
                        </Button>
                      </span>
                    )}
                  </div>
                  {p.preview && <ChangePreviewCard preview={p.preview} />}
                  <details className="text-caption text-muted-foreground">
                    <summary className="flex min-h-11 cursor-pointer items-center md:min-h-0 md:py-1">Details</summary>
                    <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-2 whitespace-pre-wrap">
                      {JSON.stringify(p.input, null, 2)}
                    </pre>
                  </details>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => decide(true)}>
                <Check /> Confirm
              </Button>
              <Button size="sm" variant="outline" onClick={() => decide(false)}>
                <X /> Cancel
              </Button>
              <span className="text-caption text-muted-foreground">or reply below to change it</span>
            </div>
          </div>
        )}

        {busy && (
          <div className="flex items-center gap-2 text-caption text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" /> Working…
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-body-small text-destructive">
            {error}
          </p>
        )}

        <div ref={bottomRef} />
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-background/80 text-body-small font-medium">
          Drop photos, videos, a GPX or a text file
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-border p-3">
        {(uploading || media.error || fileError) && (
          <p
            aria-live="polite"
            className={cn("text-caption", media.error || fileError ? "text-destructive" : "text-muted-foreground")}
          >
            {uploading
              ? `${media.stage === "shrinking" ? "Shrinking" : "Uploading"} ${queue.total > 1 ? `${queue.done + 1} of ${queue.total}: ` : ""}${queue.name}${
                  media.progress !== null ? ` · ${media.progress}%` : ""
                }`
              : [fileError, media.error].filter(Boolean).join(" · ")}
          </p>
        )}
        <AttachmentList items={attachments} onRemove={(index) => setAttachments((list) => list.filter((_, i) => i !== index))} />
        {(voice.state === "recording" || voice.state === "transcribing") && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2" data-testid="voice-note">
            {voice.state === "recording" ? (
              <>
                <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
                <span className="flex-1 text-body-small tabular-nums" aria-live="polite">
                  Recording {clock(voice.seconds)}
                  <span className="text-muted-foreground"> / {clock(voice.maxSeconds)}</span>
                </span>
                <Button type="button" size="sm" variant="ghost" onClick={voice.cancel}>
                  Discard
                </Button>
                <Button type="button" size="sm" onClick={voice.stop}>
                  <Square /> Done
                </Button>
              </>
            ) : (
              <span className="flex items-center gap-2 text-body-small" aria-live="polite">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> Turning your voice note into text…
              </span>
            )}
          </div>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(draft);
              }
            }}
            onPaste={(e) => {
              const files = [...e.clipboardData.files];
              if (files.length > 0 && !e.clipboardData.getData("text/plain")) {
                e.preventDefault();
                void addFiles(files);
              }
            }}
            rows={2}
            aria-label="Message"
            placeholder={pending.length > 0 ? "Reply to change it, or confirm above" : "Ask the Agent…"}
            disabled={!canType}
            className="min-h-11 flex-1 resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-body-small outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
          />
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.heic,.heif,.gpx,.pdf,.docx,.txt,.md,.csv,.m4a,.mp3,.ogg,.opus,.wav"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="agent-image-file"
            onChange={(e) => void addFiles([...(e.target.files ?? [])])}
          />
          <Button
            type="button"
            size="icon-lg"
            variant="outline"
            aria-label="Attach photos, videos, documents (PDF, Word), audio or a GPX route"
            title="Attach files"
            disabled={!canType || uploading}
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? <LoaderCircle className="animate-spin" /> : <Paperclip />}
          </Button>
          <Button
            type="button"
            size="icon-lg"
            variant="outline"
            aria-label="Record a voice note"
            title="Record a voice note"
            disabled={!canType || uploading || voice.state !== "idle"}
            onClick={() => void voice.start()}
          >
            {voice.state === "starting" || voice.state === "transcribing" ? <LoaderCircle className="animate-spin" /> : <Mic />}
          </Button>
          <Button
            type="submit"
            size="icon-lg"
            aria-label="Send"
            disabled={!canType || uploading || (!draft.trim() && attachments.length === 0)}
          >
            <ArrowUp />
          </Button>
        </form>
      </div>
    </div>
  );
}
