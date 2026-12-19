import { describe, expect, it, vi } from "vitest";

// The fixture tools include the real mail and content tools (server-only modules).
vi.mock("server-only", () => ({}));

import { runAgentTurn } from "@/lib/agent/loop";
import { fixtureAgentTools, scriptedAgentModel } from "@/lib/agent/e2e-fixtures";
import {
  AGENT_MODELS,
  AUTO_MODEL,
  DEFAULT_AGENT_MODEL,
  FAST_MODEL,
  STRONG_MODEL,
  agentModelGateway,
  agentModelLabel,
  isAgentModel,
  isAgentModelChoice,
  routeModel,
} from "@/lib/agent/models";

describe("agent model allowlist", () => {
  it("offers Claude Haiku, Gemini Flash and DeepSeek through the gateway", () => {
    const ids = AGENT_MODELS.map((m) => m.id);
    expect(ids.some((id) => id.startsWith("anthropic/claude-haiku"))).toBe(true);
    expect(ids.some((id) => id.startsWith("google/gemini") && id.includes("flash"))).toBe(true);
    expect(ids.filter((id) => id.startsWith("deepseek/")).length).toBeGreaterThanOrEqual(1);
    for (const id of ids) expect(id).toMatch(/^[a-z]+\/[a-z0-9.-]+$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("runs DeepSeek models only at providers headquartered outside China", () => {
    for (const { id } of AGENT_MODELS) {
      if (id.startsWith("deepseek/")) expect(agentModelGateway(id), id).toEqual({ headquarters: ["!CN"] });
      else expect(agentModelGateway(id), id).toBeUndefined();
    }
    expect(agentModelGateway("deepseek/unknown")).toBeUndefined();
  });

  it("only accepts listed ids (and Auto as a choice)", () => {
    expect(DEFAULT_AGENT_MODEL).toBe(AUTO_MODEL);
    expect(isAgentModelChoice(DEFAULT_AGENT_MODEL)).toBe(true);
    expect(isAgentModel(DEFAULT_AGENT_MODEL)).toBe(false);
    expect(isAgentModel(FAST_MODEL)).toBe(true);
    expect(isAgentModel(STRONG_MODEL)).toBe(true);
    expect(agentModelLabel(AUTO_MODEL)).toBe("Auto");
    expect(isAgentModel("openai/gpt-anything")).toBe(false);
    expect(isAgentModel(undefined)).toBe(false);
    expect(isAgentModel({ id: DEFAULT_AGENT_MODEL })).toBe(false);
  });
});

describe("Auto router", () => {
  const route = (text: string, attachments = 0, lastTools: string[] = []) => routeModel({ text, attachments, lastTools });

  it("sends quick lookups and simple actions to Haiku", () => {
    for (const text of ["who is registered for the long run?", "check in Lena", "list events", "archive that email", "how many check-ins today", "mark it read"]) {
      expect(route(text).model, text).toBe(FAST_MODEL);
    }
    expect(route("list events").reason).toBe("a quick task");
  });

  it("sends writing, drafts, reviews and design to Sonnet", () => {
    for (const text of [
      "write a journal post about Saturday",
      "make an instagram story for the trail day",
      "reply to Lena",
      "review the trail event",
      "check the event page for typos",
      "schreib einen Beitrag",
      "create a poster",
    ]) {
      expect(route(text).model, text).toBe(STRONG_MODEL);
    }
    expect(route("write a journal post").reason).toBe("asks to “write”");
  });

  it("doesn't take check-ins for checking", () => {
    expect(route("show the check-ins").model).toBe(FAST_MODEL);
    expect(route("undo the check in for Max").model).toBe(FAST_MODEL);
  });

  it("uses Sonnet for files, long messages, Google links and revisions", () => {
    expect(route("here", 2)).toEqual({ model: STRONG_MODEL, reason: "files attached" });
    expect(route("x".repeat(601)).reason).toBe("long message");
    expect(route("https://docs.google.com/document/d/abc/edit").reason).toBe("a document to read");
    expect(route("make it shorter", 0, ["save_journal_post"])).toEqual({ model: STRONG_MODEL, reason: "revising a draft" });
    expect(route("ok", 0, ["list_events"]).model).toBe(FAST_MODEL);
  });
});

describe("scripted e2e model + fixture tools", () => {
  it("lists events through the read tool", async () => {
    const result = await runAgentTurn({
      model: scriptedAgentModel("google/gemini-3.8-flash"),
      instructions: "test",
      tools: fixtureAgentTools(),
      history: [{ role: "user", content: "list events" }],
    });
    if (!result.ok) throw new Error(result.error);
    const last = result.messages.at(-1)!;
    expect(JSON.stringify(last.content)).toContain("Loop of Love");
  });

  it("echoes the chosen model id", async () => {
    const result = await runAgentTurn({
      model: scriptedAgentModel("deepseek/deepseek-v4.1-flash"),
      instructions: "test",
      tools: fixtureAgentTools(),
      history: [{ role: "user", content: "which model are you?" }],
    });
    if (!result.ok) throw new Error(result.error);
    expect(JSON.stringify(result.messages.at(-1)!.content)).toContain("deepseek/deepseek-v4.1-flash");
  });
});
