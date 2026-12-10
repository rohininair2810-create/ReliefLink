const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { seedDatabase } = require('../data/seedDataset');

async function run() {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset');
  const forceProd = args.includes('--force-prod');

  if (env.nodeEnv === 'production' && !forceProd) {
    console.error(
      'Refusing to seed demo fixtures in production environment. Pass --force-prod only if explicitly intended.'
    );
    process.exit(1);
  }

  if (reset && env.nodeEnv === 'production') {
    console.error('Refusing --reset in production environment.');
    process.exit(1);
  }

  await connectDB();
  const summary = await seedDatabase({ reset });
  console.log('[ReliefLink Seed] Completed non-destructive seed:', JSON.stringify(summary, null, 2));
}

run()
  .then(async () => {
    await disconnectDB();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('[ReliefLink Seed] Failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
