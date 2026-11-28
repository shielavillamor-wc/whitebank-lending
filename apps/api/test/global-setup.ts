import 'reflect-metadata';
import './env-setup';
import { createDataSource } from '../src/database/data-source';
import { seed } from '../src/database/seed';

/** Resets the test database once per run: drop schema, migrate, seed. */
export default async function globalSetup() {
  const dbName = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  if (!dbName.endsWith('_test')) {
    throw new Error(`e2e: refusing to reset database "${dbName}": TEST_DATABASE_URL must point to a database ending in _test`);
  }
  const ds = createDataSource(process.env.DATABASE_URL);
  try {
    await ds.initialize();
  } catch (e) {
    throw new Error(`e2e: cannot reach test database at ${process.env.DATABASE_URL}: ${(e as Error).message}`);
  }
  await ds.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await ds.runMigrations({ transaction: 'each' });
  await seed(ds, process.env.DEMO_PASSWORD!);
  await ds.destroy();
}
