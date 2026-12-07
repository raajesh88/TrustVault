import mongoose from 'mongoose';
import env from './env.js';

let transactionSupported = null;
let listenersAttached = false;

export function redactSensitiveUri(message) {
  return String(message || 'Unknown database error').replace(
    /(mongodb(?:\+srv)?:\/\/)([^/\s@]+)@/gi,
    '$1[REDACTED]@'
  );
}

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB connection error:', redactSensitiveUri(err?.message));
  });

  mongoose.connection.on('disconnected', () => {
    transactionSupported = null;
    if (!env.isTest) {
      console.warn('MongoDB connection disconnected.');
    }
  });
}

/**
 * Connect to MongoDB and probe whether replica-set transactions are supported.
 */
export async function connectDB(uri = env.mongodbUri) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  attachConnectionListeners();
  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(uri, {
      dbName: env.mongodbDbName,
      autoIndex: !env.isProduction,
      serverSelectionTimeoutMS: 10000,
    });
  } catch (err) {
    throw new Error(`Database connection failed: ${redactSensitiveUri(err?.message)}`);
  }

  try {
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    transactionSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    transactionSupported = false;
  }

  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  transactionSupported = null;
}

export function isTransactionSupported() {
  return Boolean(transactionSupported);
}
