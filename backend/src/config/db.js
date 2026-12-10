const mongoose = require('mongoose');
const env = require('./env');

async function connectDB(uri = env.mongodbUri) {
  if (!uri) {
    throw new Error('MONGODB_URI is not configured. Set MONGODB_URI in backend/.env or environment variables.');
  }

  const options = {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  };

  // Ensure the scoped 'relieflink' database is used if URI does not specify a database name
  try {
    const parsed = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, 'http://'));
    if (!parsed.pathname || parsed.pathname === '/') {
      options.dbName = 'relieflink';
    }
  } catch {
    // Let mongoose parse non-standard URIs directly
  }

  await mongoose.connect(uri, options);
  return mongoose.connection;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

async function isDBReady() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }
  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  connectDB,
  disconnectDB,
  isDBReady,
};
