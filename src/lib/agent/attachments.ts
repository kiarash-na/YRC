/**
 * Files an admin drops into the Agent chat. The browser uploads them first
 * (photos and videos to ImageKit, a video's poster too; GPX routes to the
 * `event-routes` bucket), then sends ONE plain-text message: what the admin
 * wrote, then an "Attached files:" list with each file's path. The
 * transcript stays plain JSON text; the server shows the photos themselves
 * to models that can see images (withImageParts, src/lib/agent/vision.ts),
 * and the chat renders the list as thumbnails. Client-safe.
 */

export type AgentAttachment =
  | { kind: "image"; path: string; width?: number; height?: number }
  | { kind: "video"; path: string; poster?: string; width?: number; height?: number }
  | { kind: "route"; path: string; km?: number };

export const ATTACHMENTS_HEADING = "Attached files:";

function shape(width?: number, height?: number): string {
  if (!width || !height) return "";
  const ratio = width / height;
  const orientation = ratio < 0.95 ? "portrait" : ratio > 1.05 ? "landscape" : "square";
  return ` (${width}×${height}, ${orientation})`;
}

export function attachmentLine(a: AgentAttachment): string {
  if (a.kind === "image") return `- image ${a.path}${shape(a.width, a.height)}`;
  if (a.kind === "video") return `- video ${a.path}${a.poster ? `, poster ${a.poster}` : ""}${shape(a.width, a.height)}`;
  return `- GPX route ${a.path}${a.km ? ` (${a.km} km)` : ""}`;
}

/** The message the chat sends: the admin's text, then the attachment list. */
export function composeMessage(text: string, attachments: readonly AgentAttachment[]): string {
  const body = text.trim();
  if (attachments.length === 0) return body;
  const list = [ATTACHMENTS_HEADING, ...attachments.map(attachmentLine)].join("\n");
  return body ? `${body}\n\n${list}` : list;
}

const IMAGE_LINE = /^- image (\/\S+?)(?: \((\d+)×(\d+)[^)]*\))?$/;
const VIDEO_LINE = /^- video (\/\S+?)(?:, poster (\/\S+?))?(?: \((\d+)×(\d+)[^)]*\))?$/;
const ROUTE_LINE = /^- GPX route (routes\/\S+?\.gpx)(?: \(([\d.]+) km\))?$/;

/** Inverse of composeMessage: the admin's text and the files it lists. */
export function parseMessage(content: string): { text: string; attachments: AgentAttachment[] } {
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

/** A file name ImageKit and URLs keep as-is: "IMG 12 (1).HEIC" → "IMG-12-1.HEIC". */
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
