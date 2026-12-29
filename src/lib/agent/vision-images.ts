import "server-only";

import type { ImageLoader } from "@/lib/agent/vision";
import { FOR_AGENT, picture } from "@/lib/media-store";

/** A picture as the model gets it; null when it is missing or can't be read. */
export const agentImage: ImageLoader = async (path) => {
  try {
    const made = await picture(path, FOR_AGENT);
    return made?.type === "image/jpeg" ? made.bytes : null;
  } catch {
    return null;
  }
};
