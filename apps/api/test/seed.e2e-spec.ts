import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { createDataSource } from '../src/database/data-source';
import { seed } from '../src/database/seed';
import { SEED_APPLICANTS, SEED_PRODUCTS, SEED_STAFF } from '../src/database/seed-data';

describe('seed', () => {
  let ds: DataSource;
  beforeAll(async () => (ds = await createDataSource(process.env.DATABASE_URL).initialize()));
  afterAll(async () => ds.destroy());

  it('does not duplicate rows when re-run (scenario "Re-running the seed does not duplicate accounts")', async () => {
    // global setup already seeded once; run it again
    await seed(ds, process.env.DEMO_PASSWORD!);
    for (const u of SEED_STAFF) {
      const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM staff_user WHERE username = $1', [u.username]);
      expect(n).toBe(1);
    }
    for (const a of SEED_APPLICANTS) {
      const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM applicant WHERE full_name = $1', [a.fullName]);
      expect(n).toBe(1);
    }
    for (const p of SEED_PRODUCTS) {
      const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM loan_product WHERE code = $1', [p.code]);
      expect(n).toBe(1);
    }
  });
});
