import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (see e2e/README.md) against the finished build in a local
 * Worker with a fresh database of invented people (scripts/e2e-server.sh).
 *
 * YRC_E2E=1 lets a secret cookie in as a test admin and runs the Agent on a
 * scripted mock model with in-memory tools. ImageKit uploads are intercepted
 * in the browser and the upload keys are dummies, so nothing is uploaded.
 *
 *   pnpm test:e2e                     build + start + test
 *   E2E_SKIP_BUILD=1 pnpm test:e2e    reuse the last build made for these tests
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://localhost:${PORT}`;

// Shared by the server and the browser cookie. A fixed local value is fine:
// the mode only exists on a server started with YRC_E2E=1 (never deployed).
export const E2E_SECRET = process.env.YRC_E2E_SECRET ?? "local-e2e-secret-never-deploy-0001";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 3,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "off",
    screenshot: "only-on-failure",
    // Machines with a pre-installed Chromium of another revision than this
    // Playwright release expects (no `playwright install`) point at it here.
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "bash scripts/e2e-server.sh",
    url: `${BASE_URL}/login`,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      E2E_PORT: String(PORT),
      TEST_SITE_URL: BASE_URL,
      YRC_E2E: "1",
      YRC_E2E_SECRET: E2E_SECRET,
      IMAGEKIT_PUBLIC_KEY: "public_e2e_dummy",
      IMAGEKIT_PRIVATE_KEY: "private_e2e_dummy",
    },
  },
});
