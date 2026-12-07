import env from './config/env.js';
import { connectDB, disconnectDB, redactSensitiveUri } from './config/db.js';
import { createApp } from './app.js';

let serverInstance = null;

async function startServer() {
  if (env.isProduction && env.storageProvider === 'local') {
    console.warn(
      'WARNING: STORAGE_PROVIDER=local is ephemeral on PaaS hosts. Configure supabase or s3 for persistent private storage.'
    );
  }

  const conn = await connectDB();
  console.log(`Connected to MongoDB database: ${conn.name}`);

  const app = createApp();
  serverInstance = app.listen(env.port, () => {
    console.log(`TrustVault API listening on port ${env.port} (${env.nodeEnv})`);
  });
}

async function shutdown(signal) {
  console.log(`Received ${signal}; closing TrustVault server cleanly...`);
  if (serverInstance) {
    await new Promise((resolve) => serverInstance.close(resolve));
  }
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer().catch((err) => {
  console.error('Failed to start TrustVault server:', redactSensitiveUri(err?.message));
  process.exit(1);
});
