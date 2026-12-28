import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests: no Next runtime, no network, no model tokens. Tests of src/db/
// run against a real local D1 (tests/helpers/db.ts).
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "cloudflare:workers": fileURLToPath(new URL("./tests/helpers/cloudflare-workers.ts", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // `pnpm test:coverage` — a report, not a gate (no thresholds yet).
    // Written under test-results/, which git and ESLint already ignore.
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.{ts,tsx}"],
      reporter: ["text-summary", "text", "html", "json-summary"],
      reportsDirectory: "test-results/coverage",
    },
  },
});
