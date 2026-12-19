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

export const DEFAULT_AGENT_MODEL = AGENT_MODELS[0].id;

export function isAgentModel(id: unknown): id is string {
  return typeof id === "string" && AGENT_MODELS.some((m) => m.id === id);
}

export function agentModelLabel(id: string): string {
  return AGENT_MODELS.find((m) => m.id === id)?.label ?? id;
}

/** Gateway routing options for an allowed model id, if it has any. */
export function agentModelGateway(id: string): AgentGatewayOptions | undefined {
  return AGENT_MODELS.find((m) => m.id === id)?.gateway;
}

/** Whether an allowed model is shown the attached images. */
export function agentModelVision(id: string): boolean {
  return AGENT_MODELS.find((m) => m.id === id)?.vision ?? false;
}
