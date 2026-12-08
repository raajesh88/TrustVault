import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env if present, then root .env without overriding already-set env vars
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';
const storageProvider = (process.env.STORAGE_PROVIDER || 'local').toLowerCase();

if (isProduction) {
  const required = ['MONGODB_URI'];
  if (storageProvider === 'supabase') {
    required.push('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_BUCKET');
  } else if (storageProvider === 's3') {
    required.push('S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_BUCKET');
  }
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters in production.');
  }
}

let resolvedSessionSecret = process.env.SESSION_SECRET;
if (!resolvedSessionSecret) {
  if (isProduction) {
    console.warn(
      'WARNING: SESSION_SECRET is not set. Using a CSPRNG ephemeral secret for this instance; set a persistent 64-char SESSION_SECRET in your host environment so sessions survive restarts.'
    );
    resolvedSessionSecret = crypto.randomBytes(48).toString('hex');
  } else {
    resolvedSessionSecret = isTest
      ? 'test-only-session-secret-not-for-production-use-64-chars-minimum'
      : 'dev-only-session-secret-replace-in-env-before-any-deployment-1234';
  }
}

const rawOrigins = process.env.CLIENT_ORIGIN || (isProduction ? '' : 'http://localhost:5173');
const allowedOrigins = rawOrigins
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (isProduction && allowedOrigins.length === 0) {
  console.warn(
    'WARNING: CLIENT_ORIGIN is not set. All cross-origin browser requests are denied by CORS until CLIENT_ORIGIN is configured.'
  );
}

const env = {
  nodeEnv,
  isProduction,
  isTest,
  port: Number(process.env.PORT || 5000),
  allowedOrigins,
  mongodbUri: isTest
    ? process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/trustvault_test'
    : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/trustvault',
  mongodbDbName: isTest
    ? process.env.MONGODB_TEST_DB_NAME || 'trustvault_test'
    : process.env.MONGODB_DB_NAME || 'trustvault',
  sessionSecret: resolvedSessionSecret,
  sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS || 86400),
  cookieName: process.env.COOKIE_NAME || 'trustvault.sid',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || (isTest ? 4 : 12)),
  maxFileSizeBytes: Number(process.env.MAX_FILE_SIZE_BYTES || 10 * 1024 * 1024),
  storageProvider,
  localStoragePath: path.resolve(
    __dirname,
    '..',
    process.env.LOCAL_STORAGE_PATH || './storage_private'
  ),
  supabase: {
    url: process.env.SUPABASE_URL || '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    bucket: process.env.SUPABASE_BUCKET || 'trustvault-private',
  },
  s3: {
    region: process.env.S3_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    bucket: process.env.S3_BUCKET || '',
  },
  auditGenesisHash:
    process.env.AUDIT_GENESIS_HASH ||
    '0000000000000000000000000000000000000000000000000000000000000000',
  adminSeed: {
    name: process.env.ADMIN_SEED_NAME || 'TrustVault System Admin',
    email: process.env.ADMIN_SEED_EMAIL || '',
    password: process.env.ADMIN_SEED_PASSWORD || '',
  },
};

export default env;
