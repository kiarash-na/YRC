import {
  APICallError,
  generateText,
  jsonSchema,
  tool,
  type JSONSchema7,
  type LanguageModel,
  type ModelMessage,
  type ToolCallPart,
  type ToolResultPart,
  type ToolSet,
} from "ai";

import type { ChangePreview } from "@/lib/agent/event-preview";
import { DECLINED, HELD_BACK, MOVED_ON, REPLIED } from "@/lib/agent/notes";
import type { AgentGatewayOptions } from "@/lib/agent/models";

/**
 * The admin Agent's tool loop, provider-neutral (any AI SDK language model:
 * the AI Gateway in production, a scripted mock in tests).
 *
 * Tools are declared to the model WITHOUT an execute function, so every
 * generateText call is exactly one model step and we decide what runs:
 * read-only tools run immediately; a step that asks for any mutating tool
 * pauses and returns those calls for the admin to confirm. The transcript is
 * plain JSON (AI SDK ModelMessage[]) that the client keeps and sends back.
 *
 * Before a change reaches the admin, the tool's `prepare` checks it the way
 * the write will (an invalid one goes straight back to the model to fix, so
 * the admin never confirms a change that can only fail) and builds the
 * approval card's preview. Instead of deciding, the admin may reply: the
 * pending changes are declined and the reply goes to the model, which
 * usually proposes a revised change.
 */

export interface LoopTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  mutates: boolean;
  /**
   * One line for the approval card. May look things up (e.g. a member's
   * name for an id), so the admin confirms what will really change.
   */
  summarize: (input: Record<string, unknown>) => string | Promise<string>;
  /**
   * Mutating tools: check the call before the admin sees it and describe it.
   * Throwing an expected error (isExpectedToolError) hands the error back to
   * the model instead of asking the admin.
   */
  prepare?: (input: Record<string, unknown>) => Promise<{ summary: string; preview?: ChangePreview }>;
  run: (input: Record<string, unknown>) => Promise<unknown>;
}

export interface PendingCall {
  id: string;
  name: string;
  summary: string;
  input: Record<string, unknown>;
  /** What the change will look like (event drafts and diffs). */
  preview?: ChangePreview;
}

export type TurnResult =
  | { ok: true; messages: ModelMessage[]; pending: PendingCall[] }
  | { ok: false; error: string; messages: ModelMessage[] };

export interface TurnOptions {
  model: LanguageModel;
  instructions: string;
  tools: ReadonlyMap<string, LoopTool>;
  /** Transcript ending with a user message, or a paused assistant step. */
  history: ModelMessage[];
  /** For a paused step: tool call id → approved? Missing = declined. */
  approvals?: Record<string, boolean>;
  /**
   * For a paused step: the admin wrote this instead of deciding. Every
   * pending change is declined (marked as answered by this reply) and the
   * reply is added as the next user message.
   */
  reply?: string;
  /**
   * Rewrites the transcript for the model call only (e.g. adds image parts).
   * If a call with the rewritten transcript is refused (4xx), the step is
   * retried once without it and the rest of the turn goes without.
   */
  prepareMessages?: (messages: ModelMessage[]) => ModelMessage[] | Promise<ModelMessage[]>;
  maxSteps?: number;
  /**
   * Wall-clock budget for the whole turn, in ms (default 240 s, under the
   * route's 300 s limit): no new step starts after it, and a model call
   * running into it is cut off.
   */
  timeBudgetMs?: number;
  /** Errors a tool may throw that are the model's fault (shown to it, not logged). */
  isExpectedToolError?: (error: unknown) => boolean;
  /** AI Gateway routing (providerOptions.gateway), e.g. which providers may serve the model. */
  gateway?: AgentGatewayOptions;
}

export { DECLINED, HELD_BACK, MOVED_ON, REPLIED };
export const STEP_LIMIT_TEXT = "I stopped after many steps. Tell me how you'd like to continue.";
export const TIME_LIMIT_TEXT = "This is taking a while, so I paused here. Say “continue” and I'll carry on.";
export const EMPTY_STEP_TEXT =
  "The model sent back nothing. Try again, or pick another model in the menu above.";
export const CUT_OFF_TEXT =
  "My answer was cut off because it got too long. Ask again for a shorter version, or one part at a time.";
const MAX_RESULT_CHARS = 60_000;
const MAX_OUTPUT_TOKENS = 16_000;

function asInput(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Tool calls in the trailing assistant message(s) that have no result yet. */
export function openToolCalls(messages: ModelMessage[]): ToolCallPart[] {
  const answered = new Set<string>();
  const calls: ToolCallPart[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role === "user") break;
    if (typeof message.content === "string") continue;
    if (message.role === "tool") {
      for (const part of message.content) {
        if (part.type === "tool-result") answered.add(part.toolCallId);
      }
    } else if (message.role === "assistant") {
      const open = message.content.filter(
        (part): part is ToolCallPart =>
          part.type === "tool-call" && !part.providerExecuted && !answered.has(part.toolCallId),
      );
      calls.unshift(...open);
    }
  }
  return calls;
}

function toolSetFor(tools: ReadonlyMap<string, LoopTool>): ToolSet {
  const set: ToolSet = {};
  for (const t of tools.values()) {
    // No execute (we run tools ourselves) and no SDK-side validation: our
    // executors validate and return readable errors the model can fix.
    set[t.name] = tool({
      description: t.description,
      inputSchema: jsonSchema(t.inputSchema as JSONSchema7),
    });
  }
  return set;
}

async function execute(
  call: ToolCallPart,
  tools: ReadonlyMap<string, LoopTool>,
  isExpected: (error: unknown) => boolean,
): Promise<ToolResultPart> {
  const base = { type: "tool-result" as const, toolCallId: call.toolCallId, toolName: call.toolName };
  const t = tools.get(call.toolName);
  if (!t) return { ...base, output: { type: "error-text", value: `Unknown tool ${call.toolName}.` } };
  try {
    const result = await t.run(asInput(call.input));
    const text = JSON.stringify(result ?? { ok: true });
    return {
      ...base,
      output: {
        type: "text",
        value: text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)}… (truncated)` : text,
      },
    };
  } catch (error) {
    if (!isExpected(error)) console.error(`agent tool ${call.toolName} failed:`, error);
    return {
      ...base,
      output: { type: "error-text", value: error instanceof Error ? error.message : "Tool failed." },
    };
  }
}

/**
 * Append tool results. The SDK itself answers invalid calls (unknown tool,
 * malformed input) in a trailing tool message; merge into it so the results
 * of one step stay in one message, as providers expect.
 */
function pushToolResults(messages: ModelMessage[], results: ToolResultPart[]) {
  const last = messages.at(-1);
  if (last?.role === "tool") {
    messages[messages.length - 1] = { ...last, content: [...last.content, ...results] };
  } else {
    messages.push({ role: "tool", content: results });
  }
}

const toolLabel = (name: string) => name.replaceAll("_", " ");

export interface PreparedCalls {
  pending: PendingCall[];
  /** Mutating calls whose input can't work, with the error for the model. */
  invalid: Map<string, string>;
}

export async function pendingFor(
  calls: ToolCallPart[],
  tools: ReadonlyMap<string, LoopTool>,
  isExpected: (error: unknown) => boolean = () => false,
): Promise<PreparedCalls> {
  const invalid = new Map<string, string>();
  const pending = await Promise.all(
    calls
      .filter((c) => tools.get(c.toolName)?.mutates ?? true)
      .map(async (c): Promise<PendingCall> => {
        const input = asInput(c.input);
        const t = tools.get(c.toolName);
        let summary = `Unknown tool ${c.toolName}`;
        let preview: ChangePreview | undefined;
        if (t?.prepare) {
          try {
            ({ summary, preview } = await t.prepare(input));
            return { id: c.toolCallId, name: c.toolName, input, summary, ...(preview ? { preview } : {}) };
          } catch (error) {
            if (isExpected(error)) {
              invalid.set(c.toolCallId, error instanceof Error ? error.message : "Invalid input.");
              return { id: c.toolCallId, name: c.toolName, input, summary };
            }
            // A lookup failed: still ask the admin; the write checks again.
            console.error(`agent prepare for ${c.toolName} failed:`, error);
          }
        }
        if (t) {
          try {
            summary = await t.summarize(input);
          } catch (error) {
            console.error(`agent summary for ${c.toolName} failed:`, error);
            summary = toolLabel(c.toolName);
          }
        }
        return { id: c.toolCallId, name: c.toolName, input, summary };
      }),
  );
  return { pending: pending.filter((p) => !invalid.has(p.id)), invalid };
}

/**
 * Tool calls an earlier turn left without a result (the admin typed while
 * a change was pending, a request failed half-way) get one, so providers
 * accept the transcript: every tool call needs its result.
 */
export function closeDanglingCalls(messages: ModelMessage[]): ModelMessage[] {
  const answered = new Set<string>();
  for (const m of messages) {
    if (m.role === "tool") for (const part of m.content) if (part.type === "tool-result") answered.add(part.toolCallId);
  }
  const out: ModelMessage[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    out.push(m);
    if (m.role !== "assistant" || typeof m.content === "string") continue;
    const open = m.content.filter(
      (part): part is ToolCallPart => part.type === "tool-call" && !part.providerExecuted && !answered.has(part.toolCallId),
    );
    if (open.length === 0) continue;
    const results: ToolResultPart[] = open.map((call) => ({
      type: "tool-result",
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      output: { type: "error-text", value: MOVED_ON },
    }));
    const next = messages[i + 1];
    if (next?.role === "tool") {
      out.push({ ...next, content: [...next.content, ...results] });
      i++;
    } else {
      out.push({ role: "tool", content: results });
    }
  }
  return out;
}

/**
 * Some providers number tool calls per response (`call_0`, `call_1`), so a
 * later step can repeat an id from an earlier one. Every id must be unique
 * in the transcript (results are matched by id, and Anthropic refuses
 * repeats), so a repeated one is renamed in the step's calls and results.
 */
export function withUniqueCallIds(transcript: readonly ModelMessage[], step: ModelMessage[]): ModelMessage[] {
  const used = new Set<string>();
  for (const m of transcript) {
    if (typeof m.content === "string") continue;
    for (const part of m.content) {
      if (part.type === "tool-call" || part.type === "tool-result") used.add(part.toolCallId);
    }
  }
  const renamed = new Map<string, string>();
  for (const m of step) {
    if (m.role !== "assistant" || typeof m.content === "string") continue;
    for (const part of m.content) {
      if (part.type !== "tool-call" || !used.has(part.toolCallId) || renamed.has(part.toolCallId)) continue;
      let n = 2;
      while (used.has(`${part.toolCallId}_${n}`)) n++;
      renamed.set(part.toolCallId, `${part.toolCallId}_${n}`);
      used.add(`${part.toolCallId}_${n}`);
    }
  }
  if (renamed.size === 0) return step;
  return step.map((m) => {
    if ((m.role !== "assistant" && m.role !== "tool") || typeof m.content === "string") return m;
    const content = m.content.map((part) =>
      (part.type === "tool-call" || part.type === "tool-result") && renamed.has(part.toolCallId)
        ? { ...part, toolCallId: renamed.get(part.toolCallId)! }
        : part,
    );
    return { ...m, content } as ModelMessage;
  });
}

/** Something the chat shows (reasoning alone isn't shown). */
const hasContent = (message: ModelMessage) =>
  typeof message.content === "string"
    ? message.content.trim() !== ""
    : message.content.some((part) => (part.type === "text" ? part.text.trim() !== "" : part.type !== "reasoning"));

const isTimeout = (error: unknown) =>
  error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

/**
 * The HTTP status of a model error: an APICallError's, or a gateway
 * error's (the AI Gateway turns every failure into a GatewayError, which
 * carries the status itself and keeps the APICallError only as its cause).
 */
function statusOf(error: unknown): number | undefined {
  if (APICallError.isInstance(error)) return error.statusCode;
  if (error instanceof Error && "statusCode" in error && typeof error.statusCode === "number") return error.statusCode;
  return undefined;
}

/** A refusal that a plainer request (no image parts) might not get. */
const isRequestRefusal = (error: unknown) => {
  const status = statusOf(error);
  return status != null && status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);
};

function describeError(error: unknown): string {
  if (isTimeout(error)) return "The model took too long to answer. Try again, or pick a faster model.";
  if (APICallError.isInstance(error) || statusOf(error) != null) {
    const status = statusOf(error) ?? "network";
    if (status === 401 || status === 403) {
      return "The AI Gateway rejected the request. Check VERCEL_AI_GATEWAY (or AI_GATEWAY_API_KEY).";
    }
    return `Model error (${status}): ${(error as Error).message}`;
  }
  if (error instanceof Error && /api key|oidc|unauthori[sz]ed/i.test(error.message)) {
    return "No AI Gateway credentials. Set VERCEL_AI_GATEWAY (or AI_GATEWAY_API_KEY).";
  }
  return "The agent failed. Check the server logs.";
}

/** Advance the conversation by one admin turn (or one approval round). */
export async function runAgentTurn({
  model,
  instructions,
  tools,
  history,
  approvals,
  reply,
  prepareMessages,
  maxSteps = 12,
  timeBudgetMs = 240_000,
  isExpectedToolError = () => false,
  gateway,
}: TurnOptions): Promise<TurnResult> {
  let messages = [...history];
  const deadline = Date.now() + timeBudgetMs;
  let prepare = prepareMessages;

  try {
    const last = messages.at(-1);
    if (last && last.role !== "user") {
      // Resume a paused step: run its reads and the approved writes (or,
      // when the admin replied instead, decline every write).
      const calls = openToolCalls(messages);
      if (calls.length === 0) return { ok: false, error: "Nothing to resume.", messages: history };
      const results: ToolResultPart[] = [];
      for (const call of calls) {
        const mutates = tools.get(call.toolName)?.mutates ?? true;
        if (mutates && (reply != null || approvals?.[call.toolCallId] !== true)) {
          results.push({
            type: "tool-result",
            toolCallId: call.toolCallId,
            toolName: call.toolName,
            output: { type: "error-text", value: reply != null ? REPLIED : DECLINED },
          });
        } else {
          results.push(await execute(call, tools, isExpectedToolError));
        }
      }
      pushToolResults(messages, results);
      if (reply != null) {
        const text = reply.trim();
        if (!text) return { ok: false, error: "Write a reply first.", messages: history };
        messages.push({ role: "user", content: text });
      }
    } else {
      messages = closeDanglingCalls(messages);
    }

    const toolSet = toolSetFor(tools);
    const callModel = (prompt: ModelMessage[]) =>
      generateText({
        model,
        instructions,
        messages: prompt,
        tools: toolSet,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        maxRetries: 2,
        // Leave time to answer even when a slow model runs into the budget.
        abortSignal: AbortSignal.timeout(Math.max(30_000, deadline - Date.now())),
        ...(gateway ? { providerOptions: { gateway } } : {}),
      });
    const say = (text: string): TurnResult => {
      messages.push({ role: "assistant", content: [{ type: "text", text }] });
      return { ok: true, messages, pending: [] };
    };

    for (let step = 0; step < maxSteps; step++) {
      if (step > 0 && Date.now() > deadline) return say(TIME_LIMIT_TEXT);
      let response: Awaited<ReturnType<typeof callModel>>;
      if (prepare) {
        try {
          response = await callModel(await prepare(messages));
        } catch (error) {
          if (!isRequestRefusal(error)) throw error;
          // E.g. a provider that can't use an attached image: go on without.
          console.error("agent step refused with prepared messages, retrying without:", error);
          prepare = undefined;
          response = await callModel(messages);
        }
      } else {
        response = await callModel(messages);
      }
      const stepMessages = withUniqueCallIds(messages, response.responseMessages);
      messages.push(...stepMessages);

      const calls = openToolCalls(messages);
      if (calls.length === 0) {
        const cutOff = response.finalStep.finishReason === "length";
        if (stepMessages.at(-1)?.role === "tool") {
          // Only SDK-answered invalid calls (unknown tool, broken JSON): let
          // the model see the errors, unless the JSON broke because the
          // answer ran out of room (it would only try the same again).
          if (cutOff) return say(CUT_OFF_TEXT);
          continue;
        }
        // Nothing at all (a provider error or filter returns no content).
        if (!stepMessages.some(hasContent)) return say(cutOff ? CUT_OFF_TEXT : EMPTY_STEP_TEXT);
        return { ok: true, messages, pending: [] };
      }

      const { pending, invalid } = await pendingFor(calls, tools, isExpectedToolError);
      if (invalid.size > 0) {
        // Hand the errors back (reads still run) and let the model try again.
        const results: ToolResultPart[] = [];
        for (const call of calls) {
          const error = invalid.get(call.toolCallId);
          const mutates = tools.get(call.toolName)?.mutates ?? true;
          if (error != null || mutates) {
            results.push({
              type: "tool-result",
              toolCallId: call.toolCallId,
              toolName: call.toolName,
              output: { type: "error-text", value: error ?? HELD_BACK },
            });
          } else {
            results.push(await execute(call, tools, isExpectedToolError));
          }
        }
        pushToolResults(messages, results);
        continue;
      }
      if (pending.length > 0) return { ok: true, messages, pending };

      const results: ToolResultPart[] = [];
      for (const call of calls) results.push(await execute(call, tools, isExpectedToolError));
      pushToolResults(messages, results);
    }

    return say(STEP_LIMIT_TEXT);
  } catch (error) {
    console.error("agent turn failed:", error);
    // Keep what already happened (e.g. an approved change that ran before
    // the next model call failed), so it is neither lost nor run twice.
    return { ok: false, error: describeError(error), messages };
  }
}
