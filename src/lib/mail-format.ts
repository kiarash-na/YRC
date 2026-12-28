/**
 * Pure helpers for the admin mailbox (src/lib/mail.ts, /admin/mail and the
 * Agent's mail tools): addresses, snippets, plain text → HTML for outgoing
 * mail, reply quoting, and the sandboxed document an incoming HTML email is
 * shown in. Client-safe, unit-tested (tests/mail-format.test.ts).
 */

export const MAIL_FOLDERS = ["inbox", "sent", "archive", "spam", "trash"] as const;
export type MailFolder = (typeof MAIL_FOLDERS)[number];
/** Folders a thread can be moved to (Sent is where Resend files outgoing mail). */
export const MOVE_FOLDERS = ["inbox", "archive", "spam", "trash"] as const;
export type MoveFolder = (typeof MOVE_FOLDERS)[number];

/** Files sent with one message: together at most 4 MB (a server action takes at most 4.5 MB). */
export const MAX_MAIL_FILES_BYTES = 4 * 1024 * 1024;

export const FOLDER_LABELS: Record<MailFolder, string> = {
  inbox: "Inbox",
  sent: "Sent",
  archive: "Archive",
  spam: "Spam",
  trash: "Trash",
};

export function isMailFolder(value: unknown): value is MailFolder {
  return typeof value === "string" && (MAIL_FOLDERS as readonly string[]).includes(value);
}

export function isMoveFolder(value: unknown): value is MoveFolder {
  return typeof value === "string" && (MOVE_FOLDERS as readonly string[]).includes(value);
}

const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

export function isEmailAddress(value: string): boolean {
  return value.length <= 254 && EMAIL_RE.test(value);
}

/** "Ana Ruiz <ana@x.com>" → { name: "Ana Ruiz", email: "ana@x.com" }; a bare address has no name. */
export function splitAddress(raw: string): { name: string; email: string } {
  const value = raw.trim();
  const m = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim(), email: m[2].trim().toLowerCase() };
  return { name: "", email: value.toLowerCase() };
}

/** The name if there is one, else the address. */
export function addressLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  const { name, email } = splitAddress(raw);
  return name || email;
}

export class AddressError extends Error {}

/**
 * Addresses typed in a To/Cc field: separated by commas, semicolons or new
 * lines, each a bare address or "Name <address>". Returns the bare
 * addresses (deduplicated, lowercased); throws AddressError naming the
 * first one that isn't an email address.
 */
export function parseAddressList(input: string | readonly string[] | null | undefined, max = 20): string[] {
  const joined = typeof input === "string" ? input : (input ?? []).join(",");
  const parts = joined
    .split(/[,;\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const { email } = splitAddress(part);
    if (!isEmailAddress(email)) throw new AddressError(`"${part}" isn't an email address.`);
    if (!out.includes(email)) out.push(email);
  }
  if (out.length > max) throw new AddressError(`At most ${max} addresses.`);
  return out;
}

/** One line of text for lists and reminders: whitespace collapsed, quoted history and signatures cut. */
export function snippet(text: string | null | undefined, max = 160): string {
  const body = withoutQuotedHistory(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return body.length > max ? `${body.slice(0, max - 1).trimEnd()}…` : body;
}

/**
 * The new part of a reply: everything before the first quoted block
 * ("On … wrote:", "-----Original Message-----", or a run of "> " lines).
 */
export function withoutQuotedHistory(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const cut = lines.findIndex(
    (line, i) =>
      /^\s*On .{3,200}wrote:\s*$/i.test(line) ||
      /^\s*Am .{3,200}schrieb .{0,200}:\s*$/i.test(line) ||
      /^\s*-{2,}\s*(Original Message|Ursprüngliche Nachricht)\s*-{2,}\s*$/i.test(line) ||
      (/^\s*>/.test(line) && /^\s*>/.test(lines[i + 1] ?? "")),
  );
  return (cut < 0 ? lines : lines.slice(0, cut)).join("\n").trim();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** An HTML-only email as readable text (for the Agent and for snippets). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section|table)>/gi, "\n\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<a\b[^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) =>
      label.replace(/<[^>]+>/g, "").trim() === href ? href : `${label} (${href})`,
    )
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? match;
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
    })
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g;

function linkify(escaped: string): string {
  return escaped.replace(URL_RE, (url) => `<a href="${url}">${url}</a>`);
}

/**
 * Plain text the admin (or the Agent) wrote → the HTML part of the email.
 * Personal mail, so no newsletter layout: paragraphs, line breaks, links,
 * and quoted "> " lines as a grey quote.
 */
export function textToHtml(text: string): string {
  return emailHtml({ body: text });
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function textBlocks(text: string): string {
  const trimmed = text.replace(/\r\n?/g, "\n").trim();
  if (!trimmed) return "";
  return trimmed
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split("\n");
      if (lines.every((l) => /^\s*>/.test(l))) {
        const inner = lines.map((l) => linkify(escapeHtml(l.replace(/^\s*>\s?/, "")))).join("<br>");
        return `<blockquote style="margin:0 0 0 4px;padding-left:12px;border-left:3px solid #ddd;color:#666">${inner}</blockquote>`;
      }
      return `<p style="margin:0 0 14px">${lines.map((l) => linkify(escapeHtml(l))).join("<br>")}</p>`;
    })
    .join("\n");
}

/**
 * The HTML part of a personal email: the admin's text, then the mailbox's
 * signature (if added), then the quoted message being answered (if any).
 */
export function emailHtml({ body, signature, quote }: { body: string; signature?: string | null; quote?: string }): string {
  const parts = [textBlocks(body), signature?.trim() ? signatureHtml(signature) : "", quote ? textBlocks(quote) : ""];
  return `<div style="font-family:${FONT};font-size:15px;line-height:1.55;color:#111">${parts.filter(Boolean).join("\n")}</div>`;
}

// ---------------------------------------------------------------------------
// Signatures (mail_settings.signature, migration 0022)
// ---------------------------------------------------------------------------

export const SIGNATURE_MAX = 1000;

/** The usual plain-text signature separator ("-- " on its own line), which mail apps fold away. */
const SIGNATURE_SEPARATOR = "-- ";

/**
 * A starting point for a mailbox's signature, shown until one is saved. The
 * owner's mailbox signs with his name; the others as the club.
 */
export function defaultSignature(address: string): string {
  const local = address.split("@")[0]?.toLowerCase();
  const club = ["Yas Rise Running Club · Munich", "yasrise.run", "Instagram: instagram.com/yrc_munich", "Strava: strava.com/clubs/YRCMunich"];
  if (local === "kambiz") {
    return ["Kambiz Shojaei", "Crew Lead · Hybrid Endurance & Strength Coach", ...club].join("\n");
  }
  return ["Yas Rise Community", ...club].join("\n");
}

/** The text the admin wrote with the signature under it, after the "-- " line. */
export function withSignature(text: string, signature: string | null | undefined): string {
  const sig = signature?.replace(/\r\n?/g, "\n").trim();
  if (!sig) return text;
  const body = text.trimEnd();
  return `${body ? `${body}\n\n` : ""}${SIGNATURE_SEPARATOR}\n${sig}`;
}

const SIGNATURE_LINK_RE =
  /\b([\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,})\b|\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:run|com|de|org|net|io|app|eu|club|co|me)(?:\/[^\s<>"']*[^\s<>"'.,;:!?)\]])?)/gi;

/** Addresses, links and bare domains ("yasrise.run", "strava.com/clubs/…") in a signature line as links. */
function linkifySignature(escaped: string): string {
  return escaped.replace(SIGNATURE_LINK_RE, (match, email: string | undefined, url: string | undefined) => {
    const style = "color:#111;text-decoration:underline";
    if (email) return `<a href="mailto:${email}" style="${style}">${email}</a>`;
    const href = /^https?:\/\//i.test(url!) ? url! : `https://${url}`;
    return `<a href="${href}" style="${style}">${match}</a>`;
  });
}

/**
 * The signature as a small branded block: the first line (the name) bold,
 * the rest in grey, a YRC-yellow rule on the left. Text only, no images, so
 * nothing loads remotely and spam filters stay calm. Escaped: an admin's
 * "<" stays text.
 */
export function signatureHtml(signature: string): string {
  const lines = signature.replace(/\r\n?/g, "\n").trim().split("\n").slice(0, 20);
  const rows = lines
    .map((line, i) => {
      if (!line.trim()) return `<div style="height:6px;line-height:6px;font-size:6px">&nbsp;</div>`;
      const content = linkifySignature(escapeHtml(line.trim()));
      return i === 0
        ? `<div style="font-size:15px;font-weight:700;color:#111">${content}</div>`
        : `<div>${content}</div>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 14px;border-collapse:collapse"><tr><td style="border-left:3px solid #ffcc04;padding:2px 0 2px 12px;font-family:${FONT};font-size:13px;line-height:1.5;color:#555">${rows}</td></tr></table>`;
}

function quoteDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** "On <date>, <sender> wrote:" and the original as "> " lines; empty without text. */
export function quoteOf(
  original: { from: string; receivedAt: string; text: string | null } | null,
  maxQuoted = 6000,
): string {
  if (!original?.text?.trim()) return "";
  const quoted = original.text.trim().slice(0, maxQuoted);
  const lines = quoted.split(/\r?\n/).map((l) => (l ? `> ${l}` : ">"));
  return `On ${quoteDate(original.receivedAt)}, ${addressLabel(original.from)} wrote:\n${lines.join("\n")}`;
}

/** The reply text plus the quoted message it answers, the way mail apps do. */
export function withQuote(
  reply: string,
  original: { from: string; receivedAt: string; text: string | null } | null,
  maxQuoted = 6000,
): string {
  const body = reply.trim();
  const quote = quoteOf(original, maxQuoted);
  return quote ? `${body}\n\n${quote}` : body;
}

/** "Re: Subject", without stacking prefixes. */
export function replySubject(subject: string | null | undefined): string {
  const s = (subject ?? "").trim();
  if (!s) return "Re: (no subject)";
  return /^(re|aw|sv)\s*:/i.test(s) ? s : `Re: ${s}`;
}

/** "Fwd: Subject", without stacking prefixes. */
export function forwardSubject(subject: string | null | undefined): string {
  const s = (subject ?? "").trim();
  if (!s) return "Fwd: (no subject)";
  return /^(fwd?|wg)\s*:/i.test(s) ? s : `Fwd: ${s}`;
}

/**
 * The document an incoming HTML email is shown in (an iframe with
 * `sandbox` and no scripts). Its CSP blocks every remote load: no tracking
 * pixels, no remote fonts or CSS; with `showImages` the admin's click
 * allows https images. Links open in a new tab.
 */
export function emailDocument(html: string, { showImages = false } = {}): string {
  const img = showImages ? "data: cid: https:" : "data: cid:";
  const csp = `default-src 'none'; img-src ${img}; style-src 'unsafe-inline'; font-src data:; media-src 'none'; form-action 'none'`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;padding:0;background:#fff;color:#111;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;overflow-wrap:anywhere}body{padding:4px 2px}img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap}</style></head><body>${html}</body></html>`;
}

/** Whether an HTML email loads remote images (so the viewer offers "Show images"). */
export function hasRemoteImages(html: string | null | undefined): boolean {
  return /<img\b[^>]*\bsrc\s*=\s*["']?https?:/i.test(html ?? "") || /url\(\s*["']?https?:/i.test(html ?? "");
}

/** Bytes as "12 KB" / "1.4 MB". */
export function fileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "18:04" today, "19 Dec" this year, "19 Dec 2025" before. Europe/Berlin. */
export function mailDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  if (day(date) === day(now)) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(date);
  }
  const sameYear = day(date).slice(0, 4) === day(now).slice(0, 4);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}
