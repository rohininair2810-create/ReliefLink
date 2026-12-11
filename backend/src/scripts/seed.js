const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { seedDatabase } = require('../data/seedDataset');

function extractDbName(uri) {
  try {
    const parsed = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, 'http://'));
    return parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
  } catch {
    return '';
  }
}

function isLocalUri(uri) {
  return (
    uri.includes('127.0.0.1') ||
    uri.includes('localhost') ||
    uri.startsWith('mongodb://localhost') ||
    uri.startsWith('mongodb://127.0.0.1')
  );
}

async function run() {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset');

  if (env.nodeEnv === 'production') {
    console.error('Refusing to seed demo fixtures in production environment.');
    process.exit(1);
  }

  if (!env.mongodbUri) {
    console.error('MONGODB_URI is required to run the demo seed.');
    process.exit(1);
  }

  const dbName = extractDbName(env.mongodbUri) || 'relieflink';
  const local = isLocalUri(env.mongodbUri);

  if (!local) {
    if (process.env.ALLOW_DEMO_SEED !== 'true') {
      console.error(
        'Refusing to seed a non-local database without ALLOW_DEMO_SEED=true.'
      );
      process.exit(1);
    }
    if (!/(demo|test|sandbox)/i.test(dbName)) {
      console.error(
        `Refusing to seed database '${dbName}'. Remote demo seeds must target an isolated database name containing 'demo', 'test', or 'sandbox'.`
      );
      process.exit(1);
    }
  }

  if (reset && !local && process.env.ALLOW_DEMO_SEED !== 'true') {
    console.error('Refusing --reset on a non-local database.');
    process.exit(1);
  }

  const demoPassword = (process.env.DEMO_USER_PASSWORD || '').trim();
  const adminPassword = (process.env.DEMO_ADMIN_PASSWORD || '').trim();

  if (!demoPassword || !adminPassword) {
    console.error(
      'DEMO_USER_PASSWORD and DEMO_ADMIN_PASSWORD environment variables are required.'
    );
    process.exit(1);
  }

  const weakDefaults = new Set(['admin123', 'demo123', 'password123']);
  if (!local && (weakDefaults.has(demoPassword) || weakDefaults.has(adminPassword))) {
    console.error('Refusing to seed a remote demo database with known default passwords.');
    process.exit(1);
  }

  await connectDB();
  const summary = await seedDatabase({ reset, demoPassword, adminPassword });
  console.log('[ReliefLink Seed] Completed idempotent demo seed:', JSON.stringify(summary, null, 2));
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
