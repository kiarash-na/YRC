import type { LoopTool } from "@/lib/agent/loop";
import type { AgentTool, ToolContext } from "@/lib/agent/tools";

/**
 * One Agent tool bound to the calling admin, in the agent loop's shape.
 * A file of its own (types only besides this), so the e2e fixtures can bind
 * the real mail and content tools without loading every event tool.
 */
export function loopToolOf(t: AgentTool, ctx: ToolContext): LoopTool {
  return {
    name: t.definition.name,
    description: t.definition.description,
    inputSchema: t.definition.input_schema,
    mutates: t.mutates,
    summarize: (input: Record<string, unknown>) => t.summarize(input, ctx),
    ...(t.prepare ? { prepare: (input: Record<string, unknown>) => t.prepare!(input, ctx) } : {}),
    run: (input: Record<string, unknown>) => t.run(input, ctx),
  };
}
