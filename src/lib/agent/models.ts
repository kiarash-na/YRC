/**
 * Models the admin Agent may run on, all served through the Vercel AI
 * Gateway (ids are gateway "provider/model" ids). This list is the server-side
 * allowlist: a model id from the browser is only used if it appears here.
 */
export interface AgentModel {
  id: string;
  label: string;
  /** One short line for the picker. */
  note: string;
  /** AI Gateway routing for this model (sent as providerOptions.gateway). */
  gateway?: AgentGatewayOptions;
  /** Takes images: attached photos are shown to it (src/lib/agent/vision.ts). */
  vision: boolean;
}

/**
 * The part of @ai-sdk/gateway's GatewayProviderOptions we use (`ai` doesn't
 * re-export that type). A type alias, so it fits the SDK's JSON-object
 * providerOptions. `headquarters`: route only to providers headquartered in
 * these ISO 3166-1 countries, or, with "!" before every code, to providers
 * outside them.
 */
export type AgentGatewayOptions = {
  headquarters?: string[];
};

/** DeepSeek models only run at providers outside China (never DeepSeek's own servers in China). */
const OUTSIDE_CHINA: AgentGatewayOptions = { headquarters: ["!CN"] };

export const AGENT_MODELS: readonly AgentModel[] = [
  {
    id: "anthropic/claude-haiku-5.5",
    label: "Claude Haiku 5.5",
    note: "Anthropic · fast, careful with tools",
    vision: true,
  },
  {
    id: "anthropic/claude-sonnet-5.5",
    label: "Claude Sonnet 5.5",
    note: "Anthropic · strongest: writing, drafts, reviews",
    vision: true,
  },
  {
    id: "google/gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    note: "Google · latest Flash",
    vision: true,
  },
  {
    id: "deepseek/deepseek-v4.1-flash",
    label: "DeepSeek V4.1 Flash",
    note: "DeepSeek · cheapest, no images",
    gateway: OUTSIDE_CHINA,
    vision: false,
  },
  {
    id: "deepseek/deepseek-v4-pro",
    label: "DeepSeek V4 Pro",
    note: "DeepSeek · stronger reasoning, no images",
    gateway: OUTSIDE_CHINA,
    vision: false,
  },
];

/** The picker's default: pick Haiku or Sonnet per message (routeModel). */
export const AUTO_MODEL = "auto";
export const FAST_MODEL = "anthropic/claude-haiku-5.5";
export const STRONG_MODEL = "anthropic/claude-sonnet-5.5";
export const DEFAULT_AGENT_MODEL = AUTO_MODEL;

/** A choice the picker may send: "auto" or a listed model. */
export function isAgentModelChoice(id: unknown): id is string {
  return id === AUTO_MODEL || isAgentModel(id);
}

export function isAgentModel(id: unknown): id is string {
  return typeof id === "string" && AGENT_MODELS.some((m) => m.id === id);
}

export function agentModelLabel(id: string): string {
  if (id === AUTO_MODEL) return "Auto";
  return AGENT_MODELS.find((m) => m.id === id)?.label ?? id;
}

/**
 * Words that mean the message asks for writing, design, a draft or a
 * review: work that goes to the strong model. Checked on whole words, in
 * English and German (admins write both). Regex fragments: "check" but
 * not "check in".
 */
const STRONG_WORDS = [
  // writing and media
  "write", "rewrite", "draft", "journal", "blog", "article", "post", "posts", "caption", "captions", "story", "stories",
  "instagram", "insta", "reel", "carousel", "newsletter", "broadcast", "copy", "announce", "announcement", "recap",
  "translate", "poster", "flyer", "design", "studio", "visual", "visuals", "brand", "template",
  "schreib", "schreibe", "entwurf", "beitrag", "übersetze",
  // drafting, reviewing, planning
  "create", "new event", "plan", "review", "check(?![\\s-]*ins?(?![\\p{L}]))", "fix", "improve", "polish", "suggest", "ideas", "proofread",
  "summarise", "summarize", "erstelle", "prüfe", "verbessere",
  // email that needs wording
  "reply", "respond", "answer", "antworte",
];

const STRONG_RE = new RegExp(`(^|[^\\p{L}])(${STRONG_WORDS.map((w) => w.replace(/ /g, "\\s+")).join("|")})(?=$|[^\\p{L}])`, "iu");

/** Tools whose calls carry written content: while one is being revised, stay strong. */
const DRAFTING_TOOLS = new Set([
  "create_event",
  "update_event",
  "send_mail",
  "reply_mail",
  "forward_mail",
  "create_broadcast_draft",
  "save_journal_post",
  "save_design",
  "publish_instagram",
]);

export interface RouteInput {
  /** The admin's latest message (or reply to a pending card), as sent. */
  text: string;
  /** Files listed with it (photos, videos, documents, routes). */
  attachments: number;
  /** Tool names of the latest assistant step (a draft being revised). */
  lastTools?: readonly string[];
}

/**
 * The model for one message when the picker is on Auto: short lookups and
 * simple actions ("who's registered", "check in Lena", "archive that
 * email") go to Haiku; writing, drafts from a dump of material, reviews,
 * design and long messages go to Sonnet, and so does revising a draft the
 * strong model is working on. Pure and deterministic, so confirming a card
 * runs on the same model that proposed it.
 */
export function routeModel({ text, attachments, lastTools = [] }: RouteInput): { model: string; reason: string } {
  const words = text.trim();
  if (attachments > 0) return { model: STRONG_MODEL, reason: "files attached" };
  if (words.length > 600) return { model: STRONG_MODEL, reason: "long message" };
  if (/docs\.google\.com|drive\.google\.com/i.test(words)) return { model: STRONG_MODEL, reason: "a document to read" };
  const match = words.match(STRONG_RE);
  if (match) return { model: STRONG_MODEL, reason: `asks to “${match[2].toLowerCase()}”` };
  if (lastTools.some((t) => DRAFTING_TOOLS.has(t))) return { model: STRONG_MODEL, reason: "revising a draft" };
  return { model: FAST_MODEL, reason: "a quick task" };
}

/** Gateway routing options for an allowed model id, if it has any. */
export function agentModelGateway(id: string): AgentGatewayOptions | undefined {
  return AGENT_MODELS.find((m) => m.id === id)?.gateway;
}

/** Whether an allowed model is shown the attached images. */
export function agentModelVision(id: string): boolean {
  return AGENT_MODELS.find((m) => m.id === id)?.vision ?? false;
}
