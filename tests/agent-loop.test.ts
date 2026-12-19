import type { LanguageModelV4Content, LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import type { ModelMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";

import { APICallError } from "ai";

import {
  closeDanglingCalls,
  CUT_OFF_TEXT,
  DECLINED,
  EMPTY_STEP_TEXT,
  HELD_BACK,
  MOVED_ON,
  openToolCalls,
  REPLIED,
  runAgentTurn,
  STEP_LIMIT_TEXT,
  TIME_LIMIT_TEXT,
  withUniqueCallIds,
  type LoopTool,
} from "@/lib/agent/loop";

// ---------------------------------------------------------------------------
// helpers: a model that plays back a fixed list of steps, and spy tools
// ---------------------------------------------------------------------------

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

function step(...content: LanguageModelV4Content[]): LanguageModelV4GenerateResult {
  const calls = content.some((c) => c.type === "tool-call");
  return { content, finishReason: { unified: calls ? "tool-calls" : "stop", raw: undefined }, usage, warnings: [] };
}
const say = (text: string): LanguageModelV4Content => ({ type: "text", text });
const call = (id: string, toolName: string, input: object = {}): LanguageModelV4Content => ({
  type: "tool-call",
  toolCallId: id,
  toolName,
  input: JSON.stringify(input),
});

function playback(...steps: LanguageModelV4GenerateResult[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      if (i >= steps.length) throw new Error("model called more often than scripted");
      return steps[i++];
    },
  });
}

function makeTools() {
  const listRun = vi.fn(async () => [{ slug: "loop-of-love" }]);
  const createRun = vi.fn(async (input: Record<string, unknown>) => ({ created: input.title }));
  const tools = new Map<string, LoopTool>([
    [
      "list_events",
      {
        name: "list_events",
        description: "List events",
        inputSchema: { type: "object", properties: {} },
        mutates: false,
        summarize: () => "List events",
        run: listRun,
      },
    ],
    [
      "create_event",
      {
        name: "create_event",
        description: "Create an event",
        inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
        mutates: true,
        summarize: (i) => `Create "${String(i.title)}"`,
        run: createRun,
      },
    ],
  ]);
  return { tools, listRun, createRun };
}

const user = (text: string): ModelMessage => ({ role: "user", content: text });

function toolResults(messages: ModelMessage[]) {
  return messages.flatMap((m) =>
    m.role === "tool" ? m.content.filter((p) => p.type === "tool-result") : [],
  );
}

function lastText(messages: ModelMessage[]): string {
  const last = messages.at(-1);
  if (!last || last.role !== "assistant") return "";
  if (typeof last.content === "string") return last.content;
  return last.content.map((p) => (p.type === "text" ? p.text : "")).join("");
}

// ---------------------------------------------------------------------------

describe("runAgentTurn", () => {
  it("answers plainly when no tool is needed", async () => {
    const { tools } = makeTools();
    const result = await runAgentTurn({
      model: playback(step(say("Hi!"))),
      instructions: "test",
      tools,
      history: [user("hello")],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pending).toEqual([]);
    expect(lastText(result.messages)).toBe("Hi!");
  });

  it("runs read-only tools immediately and continues", async () => {
    const { tools, listRun } = makeTools();
    const result = await runAgentTurn({
      model: playback(step(call("c1", "list_events")), step(say("One event."))),
      instructions: "test",
      tools,
      history: [user("what's on?")],
    });
    expect(listRun).toHaveBeenCalledOnce();
    expect(result.ok && result.pending).toEqual([]);
    expect(lastText(result.messages)).toBe("One event.");
    const [res] = toolResults(result.messages);
    expect(res.toolCallId).toBe("c1");
    expect(res.output).toEqual({ type: "text", value: JSON.stringify([{ slug: "loop-of-love" }]) });
  });

  it("pauses on a mutating tool without running it", async () => {
    const { tools, createRun } = makeTools();
    const result = await runAgentTurn({
      model: playback(step(say("Creating it."), call("c1", "create_event", { title: "Night Run" }))),
      instructions: "test",
      tools,
      history: [user('create "Night Run"')],
    });
    expect(createRun).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pending).toEqual([
      { id: "c1", name: "create_event", input: { title: "Night Run" }, summary: 'Create "Night Run"' },
    ]);
    expect(openToolCalls(result.messages).map((c) => c.toolCallId)).toEqual(["c1"]);
  });

  it("runs an approved call when resumed, then lets the model finish", async () => {
    const { tools, createRun } = makeTools();
    const paused = await runAgentTurn({
      model: playback(step(call("c1", "create_event", { title: "Night Run" }))),
      instructions: "test",
      tools,
      history: [user("create")],
    });
    if (!paused.ok) throw new Error(paused.error);

    const resumed = await runAgentTurn({
      model: playback(step(say("Created."))),
      instructions: "test",
      tools,
      history: paused.messages,
      approvals: { c1: true },
    });
    expect(createRun).toHaveBeenCalledWith({ title: "Night Run" });
    expect(resumed.ok && resumed.pending).toEqual([]);
    expect(lastText(resumed.messages)).toBe("Created.");
  });

  it("declines unapproved calls and tells the model", async () => {
    const { tools, createRun } = makeTools();
    const paused = await runAgentTurn({
      model: playback(step(call("c1", "create_event", { title: "A" }), call("c2", "create_event", { title: "B" }))),
      instructions: "test",
      tools,
      history: [user("create two")],
    });
    if (!paused.ok) throw new Error(paused.error);
    expect(paused.pending.map((p) => p.id)).toEqual(["c1", "c2"]);

    const resumed = await runAgentTurn({
      model: playback(step(say("Made A only."))),
      instructions: "test",
      tools,
      history: paused.messages,
      approvals: { c1: true, c2: false },
    });
    expect(createRun).toHaveBeenCalledTimes(1);
    expect(createRun).toHaveBeenCalledWith({ title: "A" });
    const results = toolResults(resumed.messages);
    expect(results.find((r) => r.toolCallId === "c2")?.output).toEqual({ type: "error-text", value: DECLINED });
  });

  it("runs reads in a mixed step only after approval, alongside the writes", async () => {
    const { tools, listRun, createRun } = makeTools();
    const paused = await runAgentTurn({
      model: playback(step(call("r1", "list_events"), call("w1", "create_event", { title: "X" }))),
      instructions: "test",
      tools,
      history: [user("list and create")],
    });
    if (!paused.ok) throw new Error(paused.error);
    expect(listRun).not.toHaveBeenCalled();
    expect(paused.pending.map((p) => p.id)).toEqual(["w1"]);

    await runAgentTurn({
      model: playback(step(say("ok"))),
      instructions: "test",
      tools,
      history: paused.messages,
      approvals: { w1: true },
    });
    expect(listRun).toHaveBeenCalledOnce();
    expect(createRun).toHaveBeenCalledOnce();
  });

  it("returns tool errors to the model instead of failing the turn", async () => {
    const { tools } = makeTools();
    tools.get("list_events")!.run = async () => {
      throw new Error("bad filter");
    };
    const result = await runAgentTurn({
      model: playback(step(call("c1", "list_events")), step(say("That failed."))),
      instructions: "test",
      tools,
      history: [user("list")],
      isExpectedToolError: () => true,
    });
    expect(result.ok).toBe(true);
    expect(toolResults(result.messages)[0].output).toEqual({ type: "error-text", value: "bad filter" });
  });

  it("never runs unknown tools; the model sees the error and answers", async () => {
    const { tools, listRun, createRun } = makeTools();
    const result = await runAgentTurn({
      model: playback(step(call("c1", "drop_database")), step(say("I can't do that."))),
      instructions: "test",
      tools,
      history: [user("do something odd")],
    });
    expect(listRun).not.toHaveBeenCalled();
    expect(createRun).not.toHaveBeenCalled();
    expect(result.ok && result.pending).toEqual([]);
    const [res] = toolResults(result.messages);
    expect(res.output.type).toBe("error-text");
    expect(lastText(result.messages)).toBe("I can't do that.");
  });

  it("keeps one tool message per step when valid and invalid calls mix", async () => {
    const { tools, listRun } = makeTools();
    const result = await runAgentTurn({
      model: playback(step(call("ok", "list_events"), call("bad", "nope")), step(say("done"))),
      instructions: "test",
      tools,
      history: [user("mixed")],
    });
    expect(listRun).toHaveBeenCalledOnce();
    const toolMessages = result.messages.filter((m) => m.role === "tool");
    expect(toolMessages).toHaveLength(1);
    expect(toolResults(result.messages).map((r) => r.toolCallId).sort()).toEqual(["bad", "ok"]);
  });

  it("stops after maxSteps of read-only tool calls", async () => {
    const { tools } = makeTools();
    const result = await runAgentTurn({
      model: playback(step(call("a", "list_events")), step(call("b", "list_events"))),
      instructions: "test",
      tools,
      history: [user("loop")],
      maxSteps: 2,
    });
    expect(result.ok).toBe(true);
    expect(lastText(result.messages)).toBe(STEP_LIMIT_TEXT);
  });

  it("reports a model failure and keeps the original history", async () => {
    const { tools } = makeTools();
    const history = [user("hello")];
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAgentTurn({
      model: new MockLanguageModelV4({
        doGenerate: async () => {
          throw new Error("boom");
        },
      }),
      instructions: "test",
      tools,
      history,
    });
    spy.mockRestore();
    expect(result).toEqual({ ok: false, error: "The agent failed. Check the server logs.", messages: history });
  });

  it("refuses to resume when nothing is waiting", async () => {
    const { tools } = makeTools();
    const result = await runAgentTurn({
      model: playback(),
      instructions: "test",
      tools,
      history: [user("hi"), { role: "assistant", content: [{ type: "text", text: "hello" }] }],
    });
    expect(result).toMatchObject({ ok: false, error: "Nothing to resume." });
  });
});

describe("gateway routing options", () => {
  it("sends the model's gateway options with every step", async () => {
    const { tools } = makeTools();
    const model = playback(step(call("c1", "list_events")), step(say("One event.")));
    await runAgentTurn({
      model,
      instructions: "test",
      tools,
      history: [user("what's on?")],
      gateway: { headquarters: ["!CN"] },
    });
    expect(model.doGenerateCalls).toHaveLength(2);
    for (const options of model.doGenerateCalls) {
      expect(options.providerOptions?.gateway).toEqual({ headquarters: ["!CN"] });
    }
  });

  it("sends no gateway options for models without any", async () => {
    const { tools } = makeTools();
    const model = playback(step(say("Hi!")));
    await runAgentTurn({ model, instructions: "test", tools, history: [user("hello")] });
    expect(model.doGenerateCalls[0].providerOptions?.gateway).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// checks before the admin sees a change, replies instead of decisions
// ---------------------------------------------------------------------------

class ExpectedError extends Error {}
const isExpected = (e: unknown) => e instanceof ExpectedError;

/** makeTools() with a create_event that checks its title in `prepare`. */
function checkedTools(prepare?: LoopTool["prepare"]) {
  const { tools, createRun, listRun } = makeTools();
  const create = tools.get("create_event")!;
  tools.set("create_event", {
    ...create,
    prepare:
      prepare ??
      (async (input) => {
        if (String(input.title ?? "").length < 3) throw new ExpectedError("title is too short.");
        return {
          summary: `Create “${String(input.title)}”`,
          preview: {
            kind: "event-duplicate",
            from: { title: "a", slug: "a", dateLabel: "x" },
            to: { title: String(input.title), slug: "b", dateLabel: "y" },
          },
        };
      }),
  });
  return { tools, createRun, listRun };
}

describe("checks before the admin is asked", () => {
  it("returns an invalid change to the model, which fixes it before the admin sees anything", async () => {
    const { tools, createRun } = checkedTools();
    const result = await runAgentTurn({
      model: playback(step(call("c1", "create_event", { title: "x" })), step(call("c2", "create_event", { title: "Night Run" }))),
      instructions: "test",
      tools,
      history: [user("create a night run")],
      isExpectedToolError: isExpected,
    });
    if (!result.ok) throw new Error(result.error);
    expect(toolResults(result.messages)).toEqual([
      expect.objectContaining({ toolCallId: "c1", output: { type: "error-text", value: "title is too short." } }),
    ]);
    expect(result.pending).toEqual([
      expect.objectContaining({ id: "c2", summary: "Create “Night Run”", preview: expect.objectContaining({ kind: "event-duplicate" }) }),
    ]);
    expect(createRun).not.toHaveBeenCalled();
  });

  it("holds back the valid sibling of an invalid change, runs the reads, and asks again", async () => {
    const { tools, listRun } = checkedTools();
    const result = await runAgentTurn({
      model: playback(
        step(call("c1", "create_event", { title: "ok title" }), call("c2", "create_event", { title: "x" }), call("r1", "list_events")),
        step(say("Fixed it next time.")),
      ),
      instructions: "test",
      tools,
      history: [user("two events")],
      isExpectedToolError: isExpected,
    });
    if (!result.ok) throw new Error(result.error);
    const byId = Object.fromEntries(toolResults(result.messages).map((r) => [r.toolCallId, r.output]));
    expect(byId.c1).toEqual({ type: "error-text", value: HELD_BACK });
    expect(byId.c2).toEqual({ type: "error-text", value: "title is too short." });
    expect(byId.r1).toMatchObject({ type: "text" });
    expect(listRun).toHaveBeenCalledTimes(1);
    expect(result.pending).toEqual([]);
  });

  it("still asks the admin when a check fails unexpectedly (the write checks again)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { tools } = checkedTools(async () => {
      throw new Error("db down");
    });
    const result = await runAgentTurn({
      model: playback(step(call("c1", "create_event", { title: "Night Run" }))),
      instructions: "test",
      tools,
      history: [user("go")],
      isExpectedToolError: isExpected,
    });
    spy.mockRestore();
    expect(result.ok && result.pending).toEqual([expect.objectContaining({ id: "c1", summary: 'Create "Night Run"' })]);
  });
});

describe("replying instead of deciding", () => {
  it("declines the pending change, adds the reply and lets the model revise", async () => {
    const { tools, createRun } = checkedTools();
    const paused = await runAgentTurn({
      model: playback(step(call("c1", "create_event", { title: "Night Run" }))),
      instructions: "test",
      tools,
      history: [user("create a night run")],
      isExpectedToolError: isExpected,
    });
    if (!paused.ok) throw new Error(paused.error);

    const model = playback(step(call("c2", "create_event", { title: "Moon Run" })));
    const revised = await runAgentTurn({
      model,
      instructions: "test",
      tools,
      history: paused.messages,
      reply: "  call it Moon Run ",
      approvals: { c1: true }, // a reply wins over any approval
      isExpectedToolError: isExpected,
    });
    if (!revised.ok) throw new Error(revised.error);
    expect(createRun).not.toHaveBeenCalled();
    expect(toolResults(revised.messages)).toEqual([
      expect.objectContaining({ toolCallId: "c1", output: { type: "error-text", value: REPLIED } }),
    ]);
    const roles = revised.messages.map((m) => m.role);
    expect(roles).toEqual(["user", "assistant", "tool", "user", "assistant"]);
    expect(revised.messages[3]).toEqual({ role: "user", content: "call it Moon Run" });
    expect(revised.pending).toEqual([expect.objectContaining({ id: "c2", summary: "Create “Moon Run”" })]);
    // The model saw the tool result before the reply.
    const prompt = model.doGenerateCalls[0].prompt;
    expect(prompt.map((m) => m.role)).toEqual(["system", "user", "assistant", "tool", "user"]);
  });

  it("refuses an empty reply and keeps the pending step", async () => {
    const { tools } = makeTools();
    const paused = await runAgentTurn({
      model: playback(step(call("c1", "create_event", { title: "Night Run" }))),
      instructions: "test",
      tools,
      history: [user("go")],
    });
    if (!paused.ok) throw new Error(paused.error);
    const result = await runAgentTurn({ model: playback(), instructions: "test", tools, history: paused.messages, reply: "  " });
    expect(result).toEqual({ ok: false, error: "Write a reply first.", messages: paused.messages });
  });
});

describe("transcript repair and failures", () => {
  it("answers tool calls a new user message left open, so providers accept the transcript", async () => {
    const dangling: ModelMessage[] = [
      user("go"),
      { role: "assistant", content: [{ type: "tool-call", toolCallId: "c1", toolName: "create_event", input: {} }] },
      user("never mind, list events"),
    ];
    expect(closeDanglingCalls(dangling)).toEqual([
      dangling[0],
      dangling[1],
      { role: "tool", content: [{ type: "tool-result", toolCallId: "c1", toolName: "create_event", output: { type: "error-text", value: MOVED_ON } }] },
      dangling[2],
    ]);

    const { tools, createRun } = makeTools();
    const model = playback(step(say("Here they are.")));
    const result = await runAgentTurn({ model, instructions: "test", tools, history: dangling });
    expect(result.ok).toBe(true);
    expect(createRun).not.toHaveBeenCalled();
    expect(model.doGenerateCalls[0].prompt.map((m) => m.role)).toEqual(["system", "user", "assistant", "tool", "user"]);
  });

  it("merges a repair into an existing partial tool message", () => {
    const messages: ModelMessage[] = [
      user("go"),
      {
        role: "assistant",
        content: [
          { type: "tool-call", toolCallId: "a", toolName: "list_events", input: {} },
          { type: "tool-call", toolCallId: "b", toolName: "create_event", input: {} },
        ],
      },
      { role: "tool", content: [{ type: "tool-result", toolCallId: "a", toolName: "list_events", output: { type: "text", value: "[]" } }] },
      user("next"),
    ];
    const repaired = closeDanglingCalls(messages);
    expect(repaired).toHaveLength(4);
    expect(repaired[2]).toMatchObject({ role: "tool", content: [{ toolCallId: "a" }, { toolCallId: "b", output: { value: MOVED_ON } }] });
  });

  it("keeps an approved change in the transcript when the model call after it fails", async () => {
    const { tools, createRun } = makeTools();
    const paused = await runAgentTurn({
      model: playback(step(call("c1", "create_event", { title: "Night Run" }))),
      instructions: "test",
      tools,
      history: [user("go")],
    });
    if (!paused.ok) throw new Error(paused.error);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAgentTurn({
      model: new MockLanguageModelV4({
        doGenerate: async () => {
          throw new Error("gateway timeout");
        },
      }),
      instructions: "test",
      tools,
      history: paused.messages,
      approvals: { c1: true },
    });
    spy.mockRestore();
    expect(createRun).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(false);
    // The result is recorded: approving again can't run it twice.
    expect(toolResults(result.messages)).toEqual([expect.objectContaining({ toolCallId: "c1", output: { type: "text", value: '{"created":"Night Run"}' } })]);
    expect(openToolCalls(result.messages)).toEqual([]);
  });

  it("hands the model call a prepared copy of the transcript, keeping the stored one as is", async () => {
    const { tools } = makeTools();
    const model = playback(step(say("Nice photo.")));
    const history = [user("look")];
    const result = await runAgentTurn({
      model,
      instructions: "test",
      tools,
      history,
      prepareMessages: (messages) => messages.map((m) => (m.role === "user" ? { ...m, content: [{ type: "text" as const, text: "LOOK" }] } : m)),
    });
    expect(model.doGenerateCalls[0].prompt[1]).toMatchObject({ role: "user", content: [{ type: "text", text: "LOOK" }] });
    expect(result.messages[0]).toEqual(user("look"));
  });

  it("waits for an async prepareMessages (the image loader is one)", async () => {
    const { tools } = makeTools();
    const model = playback(step(say("ok")));
    await runAgentTurn({
      model,
      instructions: "test",
      tools,
      history: [user("look")],
      prepareMessages: async (messages) => [...messages, user("extra")],
    });
    expect(model.doGenerateCalls[0].prompt).toHaveLength(3);
  });

  it("retries a refused step without the prepared extras (e.g. an image the provider won't take)", async () => {
    const { tools } = makeTools();
    let n = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        n++;
        if (options.prompt.length > 2) {
          throw new APICallError({ message: "unable to download image", url: "x", requestBodyValues: {}, statusCode: 400, isRetryable: false });
        }
        return step(say("Done without the photo."));
      },
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAgentTurn({
      model,
      instructions: "test",
      tools,
      history: [user("look")],
      prepareMessages: (messages) => [...messages, user("image")],
    });
    spy.mockRestore();
    expect(result.ok).toBe(true);
    expect(n).toBe(2);
    expect(lastText(result.messages)).toBe("Done without the photo.");
  });

  it("also retries when the refusal comes as a gateway error (status on the error, the APICallError as its cause)", async () => {
    // The AI Gateway turns every failure into a GatewayError like this one.
    class GatewayInvalidRequestError extends Error {
      readonly statusCode = 400;
      constructor(cause: unknown) {
        super("Invalid request", { cause });
        this.name = "GatewayInvalidRequestError";
      }
    }
    const { tools } = makeTools();
    let n = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        n++;
        if (options.prompt.length > 2) {
          throw new GatewayInvalidRequestError(
            new APICallError({ message: "bad image", url: "x", requestBodyValues: {}, statusCode: 400, isRetryable: false }),
          );
        }
        return step(say("Done without the photo."));
      },
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAgentTurn({
      model,
      instructions: "test",
      tools,
      history: [user("look")],
      prepareMessages: (messages) => [...messages, user("image")],
    });
    spy.mockRestore();
    expect(n).toBe(2);
    expect(lastText(result.messages)).toBe("Done without the photo.");
  });
});

describe("model steps that go wrong", () => {
  const empty = (finish: "stop" | "length" | "error" = "error"): LanguageModelV4GenerateResult => ({
    content: [],
    finishReason: { unified: finish, raw: undefined },
    usage,
    warnings: [],
  });

  it("says so when the model returns nothing, instead of repeating the request", async () => {
    const { tools, listRun } = makeTools();
    const model = playback(step(call("r1", "list_events")), empty());
    const result = await runAgentTurn({ model, instructions: "test", tools, history: [user("list")] });
    expect(listRun).toHaveBeenCalledTimes(1);
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(lastText(result.messages)).toBe(EMPTY_STEP_TEXT);
  });

  it("treats a step with only reasoning as empty (the chat doesn't show reasoning)", async () => {
    const { tools } = makeTools();
    const thinking = (finish: "stop" | "length"): LanguageModelV4GenerateResult => ({
      content: [{ type: "reasoning", text: "Let me think about the event..." }],
      finishReason: { unified: finish, raw: undefined },
      usage,
      warnings: [],
    });
    const quiet = await runAgentTurn({ model: playback(thinking("stop")), instructions: "test", tools, history: [user("hi")] });
    expect(lastText(quiet.messages)).toBe(EMPTY_STEP_TEXT);
    const cut = await runAgentTurn({ model: playback(thinking("length")), instructions: "test", tools, history: [user("hi")] });
    expect(lastText(cut.messages)).toBe(CUT_OFF_TEXT);
  });

  it("stops when an answer was cut off mid tool call (it would only try the same again)", async () => {
    const { tools } = makeTools();
    const cut: LanguageModelV4GenerateResult = {
      content: [{ type: "tool-call", toolCallId: "c1", toolName: "create_event", input: '{"title": "Long' }],
      finishReason: { unified: "length", raw: undefined },
      usage,
      warnings: [],
    };
    const model = playback(cut);
    const result = await runAgentTurn({ model, instructions: "test", tools, history: [user("draft it")] });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(result).toMatchObject({ ok: true, pending: [] });
    expect(lastText(result.messages)).toBe(CUT_OFF_TEXT);
    expect(openToolCalls(result.messages)).toEqual([]);
  });

  it("renames a tool call id an earlier step already used", async () => {
    const { tools } = makeTools();
    const model = playback(step(call("call_0", "list_events")), step(call("call_0", "list_events")), step(say("done")));
    const result = await runAgentTurn({ model, instructions: "test", tools, history: [user("twice")] });
    const ids = toolResults(result.messages).map((r) => r.toolCallId);
    expect(ids).toEqual(["call_0", "call_0_2"]);
    expect(withUniqueCallIds([], [user("x")])).toEqual([user("x")]);
  });

  it("pauses when the turn runs out of time instead of starting another step", async () => {
    const { tools } = makeTools();
    const model = playback(step(call("r1", "list_events")), step(say("never")));
    const result = await runAgentTurn({ model, instructions: "test", tools, history: [user("slow")], timeBudgetMs: -1 });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(lastText(result.messages)).toBe(TIME_LIMIT_TEXT);
  });
});
