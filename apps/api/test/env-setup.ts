import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(__dirname, '../.env'), quiet: true });
// e2e tests always run against the dedicated test database.
const testUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://whitebank:whitebank@localhost:5432/whitebank_lending_test';
process.env.DATABASE_URL = testUrl;
process.env.JWT_SECRET ??= 'e2e-test-secret-at-least-16-chars';
process.env.DEMO_PASSWORD = 'whitebank-demo';
