import { describe, expect, it, vi } from "vitest";

// The fixture tools include the real mail and content tools (server-only modules).
vi.mock("server-only", () => ({}));

import { runAgentTurn } from "@/lib/agent/loop";
import { fixtureAgentTools, scriptedAgentModel } from "@/lib/agent/e2e-fixtures";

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
