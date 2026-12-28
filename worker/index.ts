import { VinextCachedResponse } from "@vinext/cloudflare/cache/cdn-adapter.worker";
import handler from "vinext/server/fetch-handler";

import { answerBetweenVersions, withOwnStage } from "./between-versions";
import { forHost } from "./for-host";

export default {
  async fetch(request, env, ctx) {
    const response = await answerBetweenVersions(
      request,
      async () => handler.fetch(request, env, ctx),
      async () => handler.fetch(request, env, withOwnStage(ctx, env, VinextCachedResponse)),
    );
    return forHost(request, response);
  },
} satisfies ExportedHandler<Env>;
