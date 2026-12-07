import mongoose from 'mongoose';
import env from './env.js';

let transactionSupported = null;

/**
 * Connect to MongoDB and probe whether replica-set transactions are supported.
 */
export async function connectDB(uri = env.mongodbUri) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    autoIndex: !env.isProduction,
  });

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
