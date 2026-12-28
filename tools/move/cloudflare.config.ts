import { bindings, defineConfig, defineWorker } from "cf/config";

/** The copy program (README.md): a Worker of its own, removed after the move. */
export default defineConfig({
  worker: defineWorker({
    name: "yrc-mover",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-24",
    workersDev: true,
    previewUrls: false,
    placement: { region: "gcp:europe-central2" },
    limits: { cpuMs: 300_000 },
    observability: { enabled: true, redactQueryString: true },
    env: {
      DB: bindings.d1({ id: "12d6dd0c-c791-47fd-b3a4-f53bad22cbae", name: "yrc", jurisdiction: "eu" }),
      FILES: bindings.r2({ name: "yrc-files", jurisdiction: "eu" }),
      ARCHIVE: bindings.r2({ name: "yrc-archive", jurisdiction: "eu" }),
      MOVE_TOKEN: bindings.secret(),
      SUPABASE_URL: bindings.secret(),
      SUPABASE_SECRET_KEY: bindings.secret(),
    },
  }),
});
