import env from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

async function startServer() {
  if (env.isProduction && env.storageProvider === 'local') {
    console.warn(
      'WARNING: STORAGE_PROVIDER=local is ephemeral on PaaS hosts. Configure supabase or s3 for persistent private storage.'
    );
  }

  await connectDB();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`TrustVault API listening on port ${env.port} (${env.nodeEnv})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TrustVault server:', err.message);
  process.exit(1);
});
