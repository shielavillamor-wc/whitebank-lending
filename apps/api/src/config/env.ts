export interface Env {
  DATABASE_URL: string;
  JWT_SECRET: string;
  DEMO_PASSWORD: string;
  API_PORT: number;
}

/** Validates process env at startup. JWT_SECRET has no default on purpose (design D3). */
export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];
  const str = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).trim() : '');
  const DATABASE_URL = str('DATABASE_URL');
  const JWT_SECRET = str('JWT_SECRET');
  if (!DATABASE_URL) errors.push('DATABASE_URL is required');
  if (JWT_SECRET.length < 16) errors.push('JWT_SECRET is required (at least 16 characters)');
  const port = Number(str('API_PORT') || '4000');
  if (!Number.isInteger(port) || port <= 0) errors.push('API_PORT must be a positive integer');
  if (errors.length) throw new Error(`Invalid environment: ${errors.join('; ')}`);
  return {
    DATABASE_URL,
    JWT_SECRET,
    DEMO_PASSWORD: str('DEMO_PASSWORD') || 'whitebank-demo',
    API_PORT: port,
  };
}
