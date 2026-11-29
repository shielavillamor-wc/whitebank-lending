/** Isolated e2e stack (design D10): own database, API on 4100, backoffice on 3100. */
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://whitebank:whitebank@localhost:5432/whitebank_lending_e2e";
export const API = "http://localhost:4100";
export const WEB = "http://localhost:3100";
export const DEMO_PASSWORD = "whitebank-demo";

export function apiEnv(): Record<string, string> {
  return {
    DATABASE_URL: E2E_DATABASE_URL,
    DEMO_PASSWORD,
    JWT_SECRET: "e2e-ui-only-signing-key-0123456789abcdef",
    API_PORT: "4100",
    PROVIDER_TIMEOUT_MS: "500",
    LOGIN_RATE_LIMIT: "1000",
    TRUST_PROXY: "loopback",
    CORS_ORIGIN: WEB,
    SIMULATOR_CONTROLS_ENABLED: "true",
  };
}

export function assertE2eDatabase(url: string) {
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith("_e2e")) {
    throw new Error(`UI e2e: refusing to reset database "${name}"; E2E_DATABASE_URL must name a database ending in _e2e`);
  }
  return name;
}
