const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');

async function startServer() {
  await connectDB();

  const server = app.listen(env.port, env.host, () => {
    console.log(
      `[ReliefLink API] Running in ${env.nodeEnv} mode on http://${env.host}:${env.port}`
    );
    console.log('[ReliefLink API] Connected to MongoDB.');
  });

  const shutdown = async () => {
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    process.exit(0);
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start ReliefLink server:', err.message);
    process.exit(1);
  });
}

module.exports = { startServer };
