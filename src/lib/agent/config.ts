import "server-only";

import { env } from "cloudflare:workers";
import { createAI } from "agents/models/ai-sdk";

/** The model the admin Agent runs on: reads images, calls tools, 256,000 tokens. */
export const AGENT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
/** The model that writes down voice notes. */
export const SPEECH_MODEL = "@cf/openai/whisper-large-v3-turbo";

/**
 * Both run at Cloudflare, through our AI Gateway. Neither the gateway nor its
 * log keeps what admins write: an answer from its cache would repeat old data.
 */
const ai = () => createAI({ binding: env.AI, id: "yrc", collectLog: false, skipCache: true });

/** Without thinking first: with it a simple question takes many times as long. */
export const agentModel = () => ai()(AGENT_MODEL, { chatTemplateKwargs: { enable_thinking: false } });
export const speechModel = () => ai().transcription(SPEECH_MODEL);
