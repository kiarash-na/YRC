import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests: pure logic only (no Next runtime, no network, no model tokens).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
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
