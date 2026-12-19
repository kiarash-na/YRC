"use server";

import { createGateway, transcribe, type LanguageModel, type ModelMessage } from "ai";

import { requireAdmin } from "@/lib/admin";
import { composeMessage, parseMessage } from "@/lib/agent/attachments";
import { agentConfigured, gatewayApiKey } from "@/lib/agent/config";
import { agentInstructions } from "@/lib/agent/instructions";
import { runAgentTurn, type LoopTool, type PendingCall, type TurnResult } from "@/lib/agent/loop";
import {
  agentModelGateway,
  agentModelVision,
  isAgentModel,
  routeModel,
} from "@/lib/agent/models";
import { agentLoopTools, ToolInputError } from "@/lib/agent/tools";
import { cachedLoader, withImageParts } from "@/lib/agent/vision";
import { MAX_AUDIO_BYTES } from "@/lib/agent/attachments";
import { DocumentError, extractDocument } from "@/lib/documents";
import { isE2ERequest } from "@/lib/e2e";
import { storeGpxRoute } from "@/lib/event-route";
import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";
import { MailError } from "@/lib/mail";
import { NewsletterError } from "@/lib/newsletter";

/**
 * Admin Agent server action. Runs the provider-neutral tool loop
 * (src/lib/agent/loop.ts) on the model the admin picked, through the Vercel
 * AI Gateway. Read-only tools run immediately; mutating tool calls pause the
 * turn and come back as `pending` for the admin to confirm.
 * The client holds the transcript (ModelMessage[]) and sends it back.
 * Files dropped in the chat are uploaded by the browser first and listed in
 * the message text (src/lib/agent/attachments.ts); models that take images
 * get the photos themselves (src/lib/agent/vision.ts).
 */

export type AgentMessage = ModelMessage;
export type { PendingCall };
/** The turn, plus the model that ran it (and why, when Auto picked it). */
export type AgentResult = TurnResult & { model?: string; routed?: string };

/**
 * Advance the conversation. Pass the transcript (ending with a new user
 * message, or with an assistant step awaiting approval plus `approvals`)
 * and the model id the admin picked ("auto": routeModel picks Haiku or
 * Sonnet for the message). `reply`: for a step awaiting approval,
 * the admin's message instead of a decision (the pending changes are
 * declined and the model gets the reply).
 */
export async function agentTurn(
  history: AgentMessage[],
  approvals?: Record<string, boolean>,
  modelId?: string,
  reply?: string,
): Promise<AgentResult> {
  const { seat, user } = await requireAdmin();
  // Anything but a listed model id (normally "auto") is routed.
  const route = isAgentModel(modelId) ? null : routeModel(routeInput(history, reply));
  const id = route ? route.model : (modelId as string);
  const vision = agentModelVision(id);

  let model: LanguageModel;
  let tools: Map<string, LoopTool>;
  if (await isE2ERequest()) {
    // Token-free test mode: scripted model + in-memory tools (no DB, no API).
    const fixtures = await import("@/lib/agent/e2e-fixtures");
    model = fixtures.scriptedAgentModel(id);
    tools = fixtures.fixtureAgentTools();
  } else {
    if (!(await agentConfigured())) {
      return {
        ok: false,
        error: "The AI Gateway isn't configured. Set VERCEL_AI_GATEWAY in this environment.",
        messages: history,
      };
    }
    model = createGateway({ apiKey: gatewayApiKey() })(id);
    // The participant tools re-run requireAdmin() in this same request; the
    // points tool records `user.id` as the acting admin.
    tools = agentLoopTools({ seatId: seat.id, userId: user.id });
  }

  const result = await runAgentTurn({
    model,
    instructions: agentInstructions({ vision }),
    tools,
    history,
    approvals,
    reply: typeof reply === "string" ? capped(reply) : undefined,
    prepareMessages: vision ? imagesFor(IMAGEKIT_URL_ENDPOINT) : undefined,
    isExpectedToolError: (error) =>
      error instanceof ToolInputError || error instanceof NewsletterError || error instanceof MailError,
    // E.g. DeepSeek only through providers outside China (src/lib/agent/models.ts).
    gateway: agentModelGateway(id),
  });
  return { ...result, model: id, ...(route ? { routed: route.reason } : {}) };
}

const textOf = (message: AgentMessage | undefined): string =>
  !message
    ? ""
    : typeof message.content === "string"
      ? message.content
      : message.content.map((p) => (p.type === "text" ? p.text : "")).join("\n");

const toolsOf = (message: AgentMessage | undefined): string[] =>
  message?.role === "assistant" && Array.isArray(message.content)
    ? message.content.flatMap((p) => (p.type === "tool-call" ? [p.toolName] : []))
    : [];

/**
 * What Auto routes on: the admin's latest message (or their reply to a
 * card) with its files, and the tools of the assistant step before it. A
 * confirmation re-routes the same message, so it runs on the same model.
 */
function routeInput(history: AgentMessage[], reply?: string) {
  const lastUser = history.findLastIndex((m) => m.role === "user");
  if (typeof reply === "string") {
    const { text, attachments } = parseMessage(reply);
    return { text, attachments: attachments.length, lastTools: toolsOf(history.findLast((m) => m.role === "assistant")) };
  }
  const { text, attachments } = parseMessage(textOf(history[lastUser]));
  const before = history.slice(0, Math.max(lastUser, 0)).findLast((m) => m.role === "assistant");
  return { text, attachments: attachments.length, lastTools: toolsOf(before) };
}

/** At most 50,000 characters of the admin's text; the list of attached files stays whole. */
function capped(message: string): string {
  const { text, attachments } = parseMessage(message);
  return composeMessage(text.slice(0, 50_000), attachments.slice(0, 100));
}

/** Adds the attached photos to each model call, fetching each once per turn. */
function imagesFor(endpoint: string) {
  const load = cachedLoader();
  return (messages: AgentMessage[]) => withImageParts(messages, { endpoint, load });
}

export type RouteUploadResult = { ok: true; path: string; km: number | null } | { ok: false; error: string };

/**
 * A GPX dropped in the Agent chat: checked, parsed and stored in the
 * `event-routes` bucket like the event form's upload. The chat lists its
 * path; create_event / update_event read it back (route_gpx_path).
 */
export async function uploadAgentRoute(formData: FormData): Promise<RouteUploadResult> {
  const { admin } = await requireAdmin();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a .gpx file." };
  if (await isE2ERequest()) {
    // Test mode never writes: a made-up path with the real checks' outcome.
    return /\.gpx$/i.test(file.name)
      ? { ok: true, path: "routes/00000000-0000-4000-8000-00000000e2e0.gpx", km: 12.3 }
      : { ok: false, error: "The route must be a .gpx file of at most 4 MB." };
  }
  const stored = await storeGpxRoute(admin, file);
  return stored.ok ? { ok: true, path: stored.route.path, km: stored.route.km } : stored;
}

export type DocumentReadResult =
  | { ok: true; name: string; text: string; pages?: number; truncated: boolean }
  | { ok: false; error: string };

/**
 * A PDF, Word (.docx) or text file dropped in the Agent chat: its text,
 * for the message (src/lib/agent/attachments.ts). The file isn't kept.
 */
export async function readAgentDocument(formData: FormData): Promise<DocumentReadResult> {
  await requireAdmin();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a PDF, Word or text file." };
  try {
    const doc = await extractDocument(new Uint8Array(await file.arrayBuffer()), file.name, file.type);
    if (!doc.text) return { ok: false, error: `${file.name} is empty.` };
    return { ok: true, ...doc };
  } catch (error) {
    if (error instanceof DocumentError) return { ok: false, error: error.message };
    console.error("readAgentDocument failed:", error);
    return { ok: false, error: `${file.name} couldn't be read.` };
  }
}

export type TranscriptResult = { ok: true; text: string; seconds?: number } | { ok: false; error: string };

/** Speech-to-text models, tried in order (all through the AI Gateway). */
const TRANSCRIBE_MODELS = ["openai/gpt-4o-transcribe", "google/gemini-3.5-transcribe"] as const;

/**
 * A voice note recorded in the Agent chat (or an audio file dropped there):
 * its words, put in the composer for the admin to check and send. The audio
 * goes to the speech model through the AI Gateway and isn't kept.
 */
export async function transcribeAgentAudio(formData: FormData): Promise<TranscriptResult> {
  await requireAdmin();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "The recording is empty." };
  if (file.size > MAX_AUDIO_BYTES) {
    return { ok: false, error: "That recording is over 4 MB (about 15 minutes). Record shorter notes." };
  }
  if (await isE2ERequest()) {
    return { ok: true, text: "Voice note (test): Saturday long run, 18 km along the Isar, meet 8:30 at Reichenbachbrücke." };
  }
  if (!(await agentConfigured())) return { ok: false, error: "The AI Gateway isn't configured here." };
  const audio = new Uint8Array(await file.arrayBuffer());
  const gateway = createGateway({ apiKey: gatewayApiKey() });
  for (const id of TRANSCRIBE_MODELS) {
    try {
      const result = await transcribe({
        model: gateway.transcription(id),
        audio,
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(90_000),
      });
      const text = result.text.trim();
      if (!text) return { ok: false, error: "No speech was heard in that recording." };
      return { ok: true, text, ...(result.durationInSeconds ? { seconds: Math.round(result.durationInSeconds) } : {}) };
    } catch (error) {
      console.error(`transcribe with ${id} failed:`, error instanceof Error ? error.message : error);
    }
  }
  return { ok: false, error: "The voice note couldn't be turned into text. Try again, or type it." };
}
