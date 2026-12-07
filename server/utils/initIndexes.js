import mongoose from 'mongoose';
import { connectDB, disconnectDB, redactSensitiveUri } from '../config/db.js';
import User from '../models/User.js';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';

async function initIndexes() {
  const conn = await connectDB();
  await Promise.all([
    User.syncIndexes(),
    Document.syncIndexes(),
    Share.syncIndexes(),
    AuditLog.syncIndexes(),
    AuditChainState.syncIndexes(),
  ]);

  // Ensure TTL expiration index exists on the sessions collection used by connect-mongo
  const sessionsCollection = mongoose.connection.collection('sessions');
  await sessionsCollection.createIndex({ expires: 1 }, { expireAfterSeconds: 0, background: true });

  const [userIndexes, docIndexes, shareIndexes, auditIndexes, sessionIndexes] = await Promise.all([
    User.collection.indexes(),
    Document.collection.indexes(),
    Share.collection.indexes(),
    AuditLog.collection.indexes(),
    sessionsCollection.indexes(),
  ]);

  console.log(`Connected database: ${conn.name}`);
  console.log(`User indexes (${userIndexes.length}): ${userIndexes.map((i) => i.name).join(', ')}`);
  console.log(`Document indexes (${docIndexes.length}): ${docIndexes.map((i) => i.name).join(', ')}`);
  console.log(`Share indexes (${shareIndexes.length}): ${shareIndexes.map((i) => i.name).join(', ')}`);
  console.log(`AuditLog indexes (${auditIndexes.length}): ${auditIndexes.map((i) => i.name).join(', ')}`);
  console.log(`Session indexes (${sessionIndexes.length}): ${sessionIndexes.map((i) => i.name).join(', ')}`);
  console.log('All MongoDB indexes synchronized successfully.');
}

initIndexes()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('Index initialization failed:', redactSensitiveUri(err?.message));
    await disconnectDB();
    process.exit(1);
  });
