import { connectDB, disconnectDB } from '../config/db.js';
import User from '../models/User.js';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';

async function initIndexes() {
  await connectDB();
  await Promise.all([
    User.syncIndexes(),
    Document.syncIndexes(),
    Share.syncIndexes(),
    AuditLog.syncIndexes(),
    AuditChainState.syncIndexes(),
  ]);
  console.log('All MongoDB indexes synchronized successfully.');
}

initIndexes()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('Index initialization failed:', err.message);
    await disconnectDB();
    process.exit(1);
  });
