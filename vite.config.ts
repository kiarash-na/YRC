import { cloudflare } from "@cloudflare/vite-plugin";
import { workersCacheCdnAdapter } from "@vinext/cloudflare/cache/workers-cache-cdn-adapter";
import { bindings } from "cf/config";
import vinext from "vinext";
import { defineConfig, type Plugin } from "vite";

/** The framework writes the full path of a source file into the bundle. */
const hideBuildPath: Plugin = {
  name: "hide-build-path",
  apply: "build",
  renderChunk: {
    order: "post",
    handler: (code) =>
      code.includes(import.meta.dirname)
        ? { code: code.replaceAll(import.meta.dirname, ""), map: null }
        : null,
  },
};

/**
 * Set on the Worker once there is a value (.env.example explains each).
 * `.dev.vars` only reaches the Worker for declared names, so a local build
 * declares them; a published one doesn't, or it couldn't start without them.
 */
const OPTIONAL_SECRETS = [
  "RESEND_API_KEY",
  "STRAVA_CLIENT_ID",
  "STRAVA_CLIENT_SECRET",
  "IMAGEKIT_PRIVATE_KEY",
];

export default defineConfig(({ command }) => ({
  // Next's own copy of the picture engine. The newer one vinext brings spaces
  // the Studio's letters differently, so saved designs would change.
  resolve: {
    alias: {
      "@vercel/og": `${import.meta.dirname}/node_modules/next/dist/compiled/@vercel/og/index.edge.js`,
    },
  },
  plugins: [
    hideBuildPath,
    // Reads next.config.ts. Public pages are cached at the edge.
    vinext({ react: { compiler: true }, cache: { cdn: workersCacheCdnAdapter() } }),
    cloudflare({
      // Workers AI has no local version: local runs stay offline.
      remoteBindings: false,
      config: (config) => {
        if (!config.worker || !("env" in config.worker)) return config;
        const env = (config.worker.env ??= {});
        if (command === "serve" || process.env.LOCAL_APP === "1") {
          for (const name of OPTIONAL_SECRETS) env[name] = bindings.secret();
          // The browser tests (playwright.config.ts); a published build never gets here.
          for (const name of ["YRC_E2E", "YRC_E2E_SECRET", "IMAGEKIT_PUBLIC_KEY", "IMAGEKIT_PRIVATE_KEY", "TEST_SITE_URL"]) {
            if (process.env.YRC_E2E === "1") env[name] = bindings.text(process.env[name] ?? "");
          }
        }
        return config;
      },
      // The browser tests use their own empty database.
      ...(process.env.LOCAL_STATE && { persistState: { path: process.env.LOCAL_STATE } }),
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    }),
  ],
}));
