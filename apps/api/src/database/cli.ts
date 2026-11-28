/* Usage: node dist/database/cli.js <run|revert|seed> */
import 'reflect-metadata';
import { createDataSource } from './data-source';
import { seed } from './seed';

async function main() {
  const cmd = process.argv[2];
  const ds = await createDataSource().initialize();
  try {
    if (cmd === 'run') {
      const done = await ds.runMigrations({ transaction: 'each' });
      console.log(`Applied ${done.length} migration(s)`);
    } else if (cmd === 'revert') {
      await ds.undoLastMigration({ transaction: 'each' });
      console.log('Reverted last migration');
    } else if (cmd === 'seed') {
      await seed(ds, process.env.DEMO_PASSWORD || 'whitebank-demo');
      console.log('Seed complete');
    } else {
      throw new Error(`Unknown command "${cmd}". Use run, revert or seed.`);
    }
  } finally {
    await ds.destroy();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
