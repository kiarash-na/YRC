/**
 * Files an admin drops into the Agent chat. The browser uploads them first
 * (photos and videos to the media library, a video's poster too; GPX routes to the
 * `event-routes` bucket; PDFs and Word files are read on the server and only
 * their text comes back), then sends ONE plain-text message: what the admin
 * wrote, each document's text, then an "Attached files:" list with each
 * file's path. The
 * transcript stays plain JSON text; the server shows the photos themselves
 * to models that can see images (withImageParts, src/lib/agent/vision.ts),
 * and the chat renders the list as thumbnails. Client-safe.
 */

export type AgentAttachment =
  | { kind: "image"; path: string; width?: number; height?: number }
  | { kind: "video"; path: string; poster?: string; width?: number; height?: number }
  | { kind: "route"; path: string; km?: number }
  /** A PDF, Word or text file, read on the server; its text travels in the message. */
  | { kind: "document"; path: string; text: string; pages?: number; truncated?: boolean };

export const ATTACHMENTS_HEADING = "Attached files:";

/** Voice notes and audio files sent for transcription (a server action's body is capped at ~4.5 MB). */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
/** Documents read on the server, for the same reason. */
export const MAX_DOCUMENT_UPLOAD_BYTES = 4 * 1024 * 1024;

const AUDIO_EXT = /\.(m4a|mp3|mp4a|aac|ogg|oga|opus|wav|webm|weba|flac|amr|3gp)$/i;
const DOCUMENT_EXT = /\.(pdf|docx|txt|md|markdown|csv|tsv|html?|json|ics)$/i;

/** What the chat does with a file: by type first, then by extension. */
export function fileKind(file: { name: string; type: string }): "route" | "document" | "audio" | "media" | "unsupported" {
  const type = file.type.toLowerCase();
  if (/\.gpx$/i.test(file.name)) return "route";
  if (type === "application/pdf" || type.includes("wordprocessingml") || DOCUMENT_EXT.test(file.name)) return "document";
  if (type.startsWith("text/")) return "document";
  if (type.startsWith("audio/") || AUDIO_EXT.test(file.name)) return "audio";
  if (type.startsWith("image/") || type.startsWith("video/") || /\.(heic|heif|avif|mov|mp4|m4v|webm|mkv)$/i.test(file.name)) {
    return "media";
  }
  if (/\.(doc|rtf|odt|pages)$/i.test(file.name)) return "document";
  return "unsupported";
}

/**
 * A document's text goes in the message between these lines (before the
 * file list), so the model reads it and the chat can show it as a file.
 * `path` is the file's name: documents aren't stored anywhere.
 */
const DOC_OPEN = "[Document: ";
const DOC_CLOSE = "[End of document]";
const DOC_BLOCK = /(?:^|\n\n)\[Document: ([^\]\n]+?)(?: · (\d+) pages?)?( · cut short)?\]\n([\s\S]*?)\n\[End of document\](?=\n|$)/g;

function documentBlock(a: Extract<AgentAttachment, { kind: "document" }>): string {
  const name = a.path.replace(/[\]\n]/g, " ");
  const meta = `${a.pages ? ` · ${a.pages} page${a.pages === 1 ? "" : "s"}` : ""}${a.truncated ? " · cut short" : ""}`;
  return `${DOC_OPEN}${name}${meta}]\n${a.text.replaceAll(DOC_CLOSE, "(End of document)").trim()}\n${DOC_CLOSE}`;
}

function shape(width?: number, height?: number): string {
  if (!width || !height) return "";
  const ratio = width / height;
  const orientation = ratio < 0.95 ? "portrait" : ratio > 1.05 ? "landscape" : "square";
  return ` (${width}×${height}, ${orientation})`;
}

export function attachmentLine(a: AgentAttachment): string {
  if (a.kind === "document") return `- document ${a.path}`;
  if (a.kind === "image") return `- image ${a.path}${shape(a.width, a.height)}`;
  if (a.kind === "video") return `- video ${a.path}${a.poster ? `, poster ${a.poster}` : ""}${shape(a.width, a.height)}`;
  return `- GPX route ${a.path}${a.km ? ` (${a.km} km)` : ""}`;
}

/** The message the chat sends: the admin's text, documents' text, then the file list. */
export function composeMessage(text: string, attachments: readonly AgentAttachment[]): string {
  const files = attachments.filter((a) => a.kind !== "document");
  const docs = attachments.flatMap((a) => (a.kind === "document" ? [documentBlock(a)] : []));
  const list = files.length ? [ATTACHMENTS_HEADING, ...files.map(attachmentLine)].join("\n") : "";
  return [text.trim(), ...docs, list].filter(Boolean).join("\n\n");
}

const IMAGE_LINE = /^- image (\/\S+?)(?: \((\d+)×(\d+)[^)]*\))?$/;
const VIDEO_LINE = /^- video (\/\S+?)(?:, poster (\/\S+?))?(?: \((\d+)×(\d+)[^)]*\))?$/;
const ROUTE_LINE = /^- GPX route (routes\/\S+?\.gpx)(?: \(([\d.]+) km\))?$/;

/** Inverse of composeMessage: the admin's text and the files it lists (documents first). */
export function parseMessage(content: string): { text: string; attachments: AgentAttachment[] } {
  const docs: AgentAttachment[] = [];
  const rest = content.includes(DOC_OPEN)
    ? content.replace(DOC_BLOCK, (_, name: string, pages: string | undefined, cut: string | undefined, text: string) => {
        docs.push({ kind: "document", path: name, text, ...(pages ? { pages: Number(pages) } : {}), ...(cut ? { truncated: true } : {}) });
        return "";
      })
    : content;
  const parsed = parseFileList(rest.trim());
  return { text: parsed.text, attachments: [...docs, ...parsed.attachments] };
}

function parseFileList(content: string): { text: string; attachments: AgentAttachment[] } {
  const marker = content.lastIndexOf(ATTACHMENTS_HEADING);
  if (marker < 0 || (marker > 0 && content[marker - 1] !== "\n")) return { text: content, attachments: [] };
  const lines = content.slice(marker + ATTACHMENTS_HEADING.length).split("\n").filter((l) => l.trim());
  const attachments: AgentAttachment[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    let m = line.match(IMAGE_LINE);
    if (m) {
      attachments.push({ kind: "image", path: m[1], ...(m[2] ? { width: Number(m[2]), height: Number(m[3]) } : {}) });
      continue;
    }
    m = line.match(VIDEO_LINE);
    if (m) {
      attachments.push({
        kind: "video",
        path: m[1],
        ...(m[2] ? { poster: m[2] } : {}),
        ...(m[3] ? { width: Number(m[3]), height: Number(m[4]) } : {}),
      });
      continue;
    }
    m = line.match(ROUTE_LINE);
    if (m) {
      attachments.push({ kind: "route", path: m[1], ...(m[2] ? { km: Number(m[2]) } : {}) });
      continue;
    }
    // Not a list we wrote (the admin typed the heading): keep it as text.
    return { text: content, attachments: [] };
  }
  return { text: content.slice(0, marker).trim(), attachments };
}

/** A file name addresses keep as it is: "IMG 12 (1).HEIC" → "IMG-12-1.HEIC". */
export function safeFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const ext = dot > 0 ? name.slice(dot + 1).replace(/[^\w]/g, "") : "";
  return `${base || "file"}${ext ? `.${ext}` : ""}`;
}
