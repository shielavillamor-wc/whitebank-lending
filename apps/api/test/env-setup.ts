import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(__dirname, '../.env'), quiet: true });
// e2e tests always run against the dedicated test database.
const testUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://whitebank:whitebank@localhost:5432/whitebank_lending_test';
process.env.DATABASE_URL = testUrl;
// Tests sign in many times per file; the 429 path has its own test with a low limit.
process.env.LOGIN_RATE_LIMIT ??= '10000';
process.env.JWT_SECRET ||= 'e2e-only-signing-key-0123456789abcdef';
process.env.DEMO_PASSWORD = 'whitebank-demo';
// Short provider deadline so TIMEOUT scenarios finish quickly (design D9).
process.env.PROVIDER_TIMEOUT_MS = '200';
