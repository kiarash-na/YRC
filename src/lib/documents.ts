import "server-only";

import { htmlToText } from "@/lib/mail-format";

/**
 * Text out of the documents an admin gives the Agent: PDFs, Word (.docx),
 * plain text, and Google Docs / Sheets / Slides or Drive files shared by
 * link. The text goes into the conversation; the files themselves aren't
 * kept. Server-only (unpdf and mammoth are Node libraries).
 */

export class DocumentError extends Error {}

/** At most this much text per document goes to the model. */
export const MAX_DOCUMENT_CHARS = 40_000;
/** Bigger files are refused before reading (Vercel caps a request at ~4.5 MB anyway). */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

export interface DocumentText {
  name: string;
  text: string;
  pages?: number;
  /** The text was longer than MAX_DOCUMENT_CHARS and was cut. */
  truncated: boolean;
}

type Kind = "pdf" | "docx" | "text" | "html";

function kindOf(name: string, type = ""): Kind | null {
  const lower = name.toLowerCase();
  if (type === "application/pdf" || lower.endsWith(".pdf")) return "pdf";
  if (type.includes("wordprocessingml") || lower.endsWith(".docx")) return "docx";
  if (type === "text/html" || /\.html?$/.test(lower)) return "html";
  if (type.startsWith("text/") || /\.(txt|md|markdown|csv|tsv|json|ics)$/.test(lower)) return "text";
  return null;
}

function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00a0]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function capped(name: string, text: string, pages?: number): DocumentText {
  const clean = tidy(text);
  const truncated = clean.length > MAX_DOCUMENT_CHARS;
  return { name, text: truncated ? clean.slice(0, MAX_DOCUMENT_CHARS) : clean, ...(pages ? { pages } : {}), truncated };
}

/** The text of one file. Throws DocumentError with a message for the admin. */
export async function extractDocument(bytes: Uint8Array, name: string, type?: string): Promise<DocumentText> {
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) throw new DocumentError(`${name} is over 20 MB.`);
  const kind = kindOf(name, type);
  if (!kind) {
    if (/\.(doc|rtf|odt|pages)$/i.test(name)) {
      throw new DocumentError(`${name}: save it as .docx or PDF (or paste the text) and add it again.`);
    }
    throw new DocumentError(`${name}: the Agent reads PDF, Word (.docx) and text files.`);
  }
  try {
    if (kind === "pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { totalPages, text } = await extractText(pdf, { mergePages: true });
      const result = capped(name, text, totalPages);
      if (result.text.replace(/\s/g, "").length < 20) {
        throw new DocumentError(
          `${name} has no readable text (a scan or a designed poster). Export the page as an image and drop that in, or paste the text.`,
        );
      }
      return result;
    }
    if (kind === "docx") {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      return capped(name, value);
    }
    const decoded = new TextDecoder("utf-8").decode(bytes);
    return capped(name, kind === "html" ? htmlToText(decoded) : decoded);
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    console.error("document extract failed:", name, error instanceof Error ? error.message : error);
    throw new DocumentError(`${name} couldn't be read. Is it a valid ${kind === "pdf" ? "PDF" : kind === "docx" ? "Word file" : "text file"}?`);
  }
}

// ---------------------------------------------------------------------------
// Google Docs, Sheets, Slides and Drive links
// ---------------------------------------------------------------------------

export interface GoogleExport {
  /** Where the file's text (or the file) can be downloaded. */
  url: string;
  kind: "doc" | "sheet" | "slides" | "drive";
  id: string;
}

const ID = "([\\w-]{20,})";

/**
 * The export URL for a Google Docs / Sheets / Slides link, or the download
 * URL for a Drive file. Only works for files shared as "Anyone with the
 * link"; null for any other URL. Pure.
 */
export function googleExportUrl(raw: string): GoogleExport | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const path = url.pathname;
  if (url.hostname === "docs.google.com") {
    let m = path.match(new RegExp(`^/document/(?:u/\\d+/)?d/${ID}`));
    if (m) return { kind: "doc", id: m[1], url: `https://docs.google.com/document/d/${m[1]}/export?format=txt` };
    m = path.match(new RegExp(`^/spreadsheets/(?:u/\\d+/)?d/${ID}`));
    if (m) {
      const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get("gid");
      return {
        kind: "sheet",
        id: m[1],
        url: `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`,
      };
    }
    m = path.match(new RegExp(`^/presentation/(?:u/\\d+/)?d/${ID}`));
    if (m) return { kind: "slides", id: m[1], url: `https://docs.google.com/presentation/d/${m[1]}/export/txt` };
    return null;
  }
  if (url.hostname === "drive.google.com") {
    const m = path.match(new RegExp(`^/file/(?:u/\\d+/)?d/${ID}`)) ?? null;
    const id = m?.[1] ?? (path === "/open" || path === "/uc" ? url.searchParams.get("id") : null);
    if (id && new RegExp(`^${ID}$`).test(id)) {
      return { kind: "drive", id, url: `https://drive.google.com/uc?export=download&id=${id}` };
    }
  }
  return null;
}

const KIND_LABEL = { doc: "Google Doc", sheet: "Google Sheet", slides: "Google Slides", drive: "Drive file" } as const;

/** Read a shared Google file's text. Throws DocumentError (e.g. when it isn't shared by link). */
export async function readGoogleLink(raw: string): Promise<DocumentText & { kind: GoogleExport["kind"] }> {
  const target = googleExportUrl(raw);
  if (!target) {
    throw new DocumentError("That isn't a Google Docs, Sheets, Slides or Drive file link.");
  }
  const label = KIND_LABEL[target.kind];
  let res: Response;
  try {
    res = await fetch(target.url, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new DocumentError(`The ${label} didn't load. Try again, or download it and drop the file in.`);
  }
  const type = res.headers.get("content-type") ?? "";
  // A file that isn't shared by link answers with Google's sign-in page.
  const signIn = res.url.includes("accounts.google.com") || res.url.includes("ServiceLogin");
  if (!res.ok || signIn || (target.kind !== "drive" && type.startsWith("text/html"))) {
    throw new DocumentError(
      `The ${label} isn't shared publicly. In Google, set Share → General access → "Anyone with the link" (Viewer), then send the link again, or download it and drop the file in.`,
    );
  }
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_DOCUMENT_BYTES) throw new DocumentError(`The ${label} is over 20 MB.`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const disposition = res.headers.get("content-disposition") ?? "";
  const fileName =
    decodeURIComponent(disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ?? "") ||
    disposition.match(/filename="([^"]+)"/i)?.[1] ||
    (target.kind === "sheet" ? `${label}.csv` : `${label}.txt`);
  if (target.kind === "drive") {
    if (type.startsWith("text/html")) {
      throw new DocumentError(
        `The Drive file isn't shared publicly, or it's too big to download directly. Share it as "Anyone with the link", or download it and drop it in.`,
      );
    }
    return { ...(await extractDocument(bytes, fileName, type.split(";")[0])), kind: target.kind };
  }
  return { ...capped(fileName, new TextDecoder("utf-8").decode(bytes)), kind: target.kind };
}
