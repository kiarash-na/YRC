import { createWorkersCacheConfig } from "@vinext/cloudflare/cache/config";
import { bindings, defineConfig, defineWorker, exports, triggers } from "cf/config";

import { IS_MAIN_BUILD } from "./build-target.ts";
import { SCHEDULES } from "./worker/schedules.ts";

const cache = await createWorkersCacheConfig();

/**
 * Two Workers from one code (docs/system/dev-environment.md): a build of `main`
 * is `yrc` with the real data, every other build is `yrc-test` with invented people.
 */
const data = IS_MAIN_BUILD
  ? { database: { id: "12d6dd0c-c791-47fd-b3a4-f53bad22cbae", name: "yrc" }, files: "yrc-files", media: "yrc-media" }
  : { database: { id: "d0b51e63-0d65-4541-a756-2c276b98daaa", name: "yrc-test" }, files: "yrc-test-files", media: "yrc-test-media" };

export default defineConfig({
  worker: defineWorker({
    ...cache,
    name: IS_MAIN_BUILD ? "yrc" : "yrc-test",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-24",
    workersDev: true,
    previewUrls: false,
    triggers: IS_MAIN_BUILD ? Object.values(SCHEDULES).map((schedule) => triggers.scheduled({ schedule })) : [],
    observability: {
      enabled: true,
      // Sign-in, confirmation and check-in links carry their token in the address.
      redactQueryString: true,
    },
    // Files first, everything else goes to the Worker. No `runWorkerFirst`: a
    // missing script would get the one-year cache rule of public/_headers.
    assets: { htmlHandling: "none", notFoundHandling: "none" },
    // Photos and clips have a cache of their own (worker/media.ts).
    exports: { ...cache.exports, Media: exports.worker({ cache: { enabled: true } }) },
    env: {
      ...cache.env,
      ASSETS: bindings.assets(),
      DB: bindings.d1({ ...data.database, jurisdiction: "eu" }),
      FILES: bindings.r2({ name: data.files, jurisdiction: "eu" }),
      MEDIA: bindings.r2({ name: data.media, jurisdiction: "eu" }),
      IMAGES: bindings.images(),
      AI: bindings.ai(),

      BETTER_AUTH_SECRET: bindings.secret(),
      EMAIL_VERIFY_SECRET: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      ACCESS_ISSUER: bindings.secret(),
      ACCESS_AUDIENCE: bindings.secret(),
      TEST_SITE_URL: bindings.secret(),
      // RESEND_API_KEY, STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and
      // IMAGEKIT_PRIVATE_KEY come later and stay undeclared: the Worker has to
      // start without them. The code reads them from process.env.
    },
  }),
});
