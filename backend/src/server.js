const app = require('./app');
const env = require('./config/env');
const { initializeStore } = require('./models/store');

async function startServer() {
  await initializeStore();

  const server = app.listen(env.port, () => {
    console.log(
      `[ReliefLink API] Running in ${env.nodeEnv} mode on http://localhost:${env.port}`
    );
    console.log(
      '[ReliefLink API] Phase 1 In-Memory Store initialized (data resets on server restart).'
    );
  });

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start ReliefLink server:', err);
    process.exit(1);
  });
}

module.exports = { startServer };
