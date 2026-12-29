import { VinextCachedResponse } from "@vinext/cloudflare/cache/cdn-adapter.worker";
import handler from "vinext/server/fetch-handler";

import { answerBetweenVersions, withOwnStage } from "./between-versions";
import { forHost } from "./for-host";
import { runJob } from "./jobs";
import { answerMedia, isMedia } from "./media";
import { dropOldCookies } from "./old-cookies";

export { Media } from "./media";

export default {
  async fetch(request, env, ctx) {
    // Written into the build: a build of `main` doesn't contain these pages.
    if (process.env.YRC_BUILD !== "main") {
      const { testTools } = await import("./test-tools");
      const { ACCESS_ISSUER: issuer, ACCESS_AUDIENCE: audience } = env;
      const answer = await testTools(request, { build: process.env.YRC_BUILD, issuer, audience });
      if (answer) return answer;
    }
    if (isMedia(request)) return forHost(request, await answerMedia(request, ctx));
    const response = await answerBetweenVersions(
      request,
      async () => handler.fetch(request, env, ctx),
      async () => handler.fetch(request, env, withOwnStage(ctx, env, VinextCachedResponse)),
    );
    return dropOldCookies(request, forHost(request, response));
  },

  async scheduled(controller) {
    await runJob(controller.cron, new Date(controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
