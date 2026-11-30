import { defineConfig, devices } from "@playwright/test";

/**
 * Smoke test of the reviewer stack (reviewer-docker design D4). Start it first with
 * `docker compose up --build`, then run `pnpm --filter @whitebank/backoffice test:docker`.
 * No web server here: the stack is already running. Run it against a fresh stack
 * (`docker compose down -v` first), since an applicant can hold only one open application.
 */
export default defineConfig({
  testDir: "./e2e-docker",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL || undefined } }],
});
