export interface Env {
  DATABASE_URL: string;
  JWT_SECRET: string;
  DEMO_PASSWORD: string;
  API_PORT: number;
  CORS_ORIGINS: string[];
  LOGIN_RATE_LIMIT: number;
  /** Deadline for each simulated provider call before it counts as TIMEOUT (design D5). */
  PROVIDER_TIMEOUT_MS: number;
  /** Demo-only simulator failure toggles; 'false' turns GET/PUT /simulators off (404). */
  SIMULATOR_CONTROLS_ENABLED: boolean;
  /**
   * Express `trust proxy` (for example `loopback` or a hop count). Unset: the connecting address
   * is the client. Set it only to the backoffice hop, so the sign-in limit applies per person.
   */
  TRUST_PROXY: string | number | undefined;
}

/** Validates process env at startup. JWT_SECRET has no default on purpose (design D3). */
export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];
  const str = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).trim() : '');
  const DATABASE_URL = str('DATABASE_URL');
  const JWT_SECRET = str('JWT_SECRET');
  if (!DATABASE_URL) errors.push('DATABASE_URL is required');
  if (JWT_SECRET.length < 32) errors.push('JWT_SECRET is required (at least 32 characters)');
  else if (/replace|change-?me|example/i.test(JWT_SECRET)) errors.push('JWT_SECRET still holds a placeholder value; generate one with: openssl rand -hex 32');
  const port = Number(str('API_PORT') || '4000');
  if (!Number.isInteger(port) || port <= 0) errors.push('API_PORT must be a positive integer');
  const loginLimit = Number(str('LOGIN_RATE_LIMIT') || '10');
  if (!Number.isInteger(loginLimit) || loginLimit <= 0) errors.push('LOGIN_RATE_LIMIT must be a positive integer');
  const providerTimeout = Number(str('PROVIDER_TIMEOUT_MS') || '2000');
  if (!Number.isInteger(providerTimeout) || providerTimeout <= 0) errors.push('PROVIDER_TIMEOUT_MS must be a positive integer');
  const controls = (str('SIMULATOR_CONTROLS_ENABLED') || 'true').toLowerCase();
  if (controls !== 'true' && controls !== 'false') errors.push('SIMULATOR_CONTROLS_ENABLED must be true or false');
  const trustRaw = str('TRUST_PROXY');
  let TRUST_PROXY: string | number | undefined;
  if (trustRaw) {
    if (/^\d+$/.test(trustRaw)) TRUST_PROXY = Number(trustRaw);
    else if (/^(loopback|linklocal|uniquelocal|[0-9a-fA-F.:/]+)(\s*,\s*(loopback|linklocal|uniquelocal|[0-9a-fA-F.:/]+))*$/.test(trustRaw)) TRUST_PROXY = trustRaw;
    else errors.push('TRUST_PROXY must be a hop count, loopback/linklocal/uniquelocal, or a comma-separated list of addresses/subnets');
  }
  if (errors.length) throw new Error(`Invalid environment: ${errors.join('; ')}`);
  return {
    DATABASE_URL,
    JWT_SECRET,
    DEMO_PASSWORD: str('DEMO_PASSWORD') || 'whitebank-demo',
    API_PORT: port,
    CORS_ORIGINS: (str('CORS_ORIGIN') || 'http://localhost:3000').split(',').map((o) => o.trim()).filter(Boolean),
    LOGIN_RATE_LIMIT: loginLimit,
    PROVIDER_TIMEOUT_MS: providerTimeout,
    SIMULATOR_CONTROLS_ENABLED: controls === 'true',
    TRUST_PROXY,
  };
}
