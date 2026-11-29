import { defineConfig, devices } from "@playwright/test";
import { apiEnv, WEB } from "./e2e/env";

/**
 * Browser tests against the real API and backoffice (design D10). Build both first
 * (`pnpm build` at the repo root); `pnpm test:ui` then starts them on 4100 / 3100.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: WEB, trace: "retain-on-failure" },
  // PLAYWRIGHT_CHANNEL=chrome uses an installed Google Chrome (local runs); CI downloads Chromium.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL || undefined } }],
  webServer: [
    {
      // Fresh e2e database first (guarded to *_e2e), then the API.
      command: "node ../backoffice/e2e/prepare-db.mjs && node dist/main.js",
      cwd: "../api",
      env: apiEnv(),
      url: "http://localhost:4100/health",
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "pnpm exec next start -p 3100",
      env: { API_URL: "http://localhost:4100", TRUSTED_PROXY_HOPS: "0" },
      url: `${WEB}/login`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // A backoffice whose API is unreachable (127.0.0.1:9 is the reserved discard port, never listening), for the error-page test.
      command: "pnpm exec next start -p 3200",
      env: { API_URL: "http://127.0.0.1:9", TRUSTED_PROXY_HOPS: "0" },
      url: "http://localhost:3200/login",
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
