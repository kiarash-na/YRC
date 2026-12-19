"use server";

import { createGateway, type LanguageModel, type ModelMessage } from "ai";

import { requireAdmin } from "@/lib/admin";
import { composeMessage, parseMessage } from "@/lib/agent/attachments";
import { agentConfigured, gatewayApiKey } from "@/lib/agent/config";
import { agentInstructions } from "@/lib/agent/instructions";
import { runAgentTurn, type LoopTool, type PendingCall, type TurnResult } from "@/lib/agent/loop";
import { DEFAULT_AGENT_MODEL, agentModelGateway, agentModelVision, isAgentModel } from "@/lib/agent/models";
import { agentLoopTools, ToolInputError } from "@/lib/agent/tools";
import { cachedLoader, withImageParts } from "@/lib/agent/vision";
import { isE2ERequest } from "@/lib/e2e";
import { storeGpxRoute } from "@/lib/event-route";
import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";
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
export type AgentResult = TurnResult;

/**
 * Advance the conversation. Pass the transcript (ending with a new user
 * message, or with an assistant step awaiting approval plus `approvals`)
 * and the model id the admin picked. `reply`: for a step awaiting approval,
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
  const id = isAgentModel(modelId) ? modelId : DEFAULT_AGENT_MODEL;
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

  return runAgentTurn({
    model,
    instructions: agentInstructions({ vision }),
    tools,
    history,
    approvals,
    reply: typeof reply === "string" ? capped(reply) : undefined,
    prepareMessages: vision ? imagesFor(IMAGEKIT_URL_ENDPOINT) : undefined,
    isExpectedToolError: (error) => error instanceof ToolInputError || error instanceof NewsletterError,
    // E.g. DeepSeek only through providers outside China (src/lib/agent/models.ts).
    gateway: agentModelGateway(id),
  });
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
