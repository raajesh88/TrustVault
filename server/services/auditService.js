import crypto from 'crypto';
import mongoose from 'mongoose';
import env from '../config/env.js';
import { isTransactionSupported } from '../config/db.js';
import AuditLog from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';

const STATE_DOC_ID = 'global';
const LOCK_TTL_MS = 5000;
const MAX_LOCK_WAIT_MS = 10000;

let inProcessQueue = Promise.resolve();

function canonicalize(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value instanceof mongoose.Types.ObjectId) {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) {
        sorted[key] = canonicalize(value[key]);
      }
    }
    return sorted;
  }
  return value;
}

export function computeAuditHash({
  sequence,
  actorId,
  action,
  documentId,
  timestamp,
  metadata,
  previousHash,
}) {
  const payload = canonicalize({
    sequence,
    actorId: actorId.toString(),
    action,
    documentId: documentId ? documentId.toString() : null,
    timestamp: timestamp instanceof Date ? timestamp.toISOString() : new Date(timestamp).toISOString(),
    metadata: metadata || {},
    previousHash,
  });

  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

async function ensureChainState(session = null) {
  const options = { upsert: true, new: true };
  if (session) {
    options.session = session;
  }

  return AuditChainState.findOneAndUpdate(
    { _id: STATE_DOC_ID },
    {
      $setOnInsert: {
        _id: STATE_DOC_ID,
        lastSequence: 0,
        lastHash: env.auditGenesisHash,
        lockUntil: null,
      },
    },
    options
  );
}

async function acquireChainLock() {
  await ensureChainState();
  const deadline = Date.now() + MAX_LOCK_WAIT_MS;

  while (Date.now() < deadline) {
    const now = new Date();
    const lockExpiry = new Date(now.getTime() + LOCK_TTL_MS);

    const locked = await AuditChainState.findOneAndUpdate(
      {
        _id: STATE_DOC_ID,
        $or: [{ lockUntil: null }, { lockUntil: { $lt: now } }],
      },
      {
        $set: { lockUntil: lockExpiry },
      },
      { new: true }
    );

    if (locked) {
      return locked;
    }

    await new Promise((resolve) => setTimeout(resolve, 15));
  }

  throw new Error('Timed out waiting for audit chain lock');
}

async function releaseChainLock() {
  await AuditChainState.updateOne({ _id: STATE_DOC_ID }, { $set: { lockUntil: null } });
}

async function appendWithSession({ actorId, action, documentId = null, metadata = {} }, session) {
  const state = await ensureChainState(session);
  const sequence = state.lastSequence + 1;
  const previousHash = state.lastHash;
  const timestamp = new Date(Date.now());

  const currentHash = computeAuditHash({
    sequence,
    actorId,
    action,
    documentId,
    timestamp,
    metadata,
    previousHash,
  });

  const [created] = await AuditLog.create(
    [
      {
        sequence,
        actorId,
        action,
        documentId: documentId || null,
        timestamp,
        metadata,
        previousHash,
        currentHash,
      },
    ],
    { session }
  );

  await AuditChainState.updateOne(
    { _id: STATE_DOC_ID },
    {
      $set: {
        lastSequence: sequence,
        lastHash: currentHash,
        lockUntil: null,
      },
    },
    { session }
  );

  return created;
}

async function appendStandalone({ actorId, action, documentId = null, metadata = {} }) {
  const state = await acquireChainLock();
  try {
    const sequence = state.lastSequence + 1;
    const previousHash = state.lastHash;
    const timestamp = new Date(Date.now());

    const currentHash = computeAuditHash({
      sequence,
      actorId,
      action,
      documentId,
      timestamp,
      metadata,
      previousHash,
    });

    const created = await AuditLog.create({
      sequence,
      actorId,
      action,
      documentId: documentId || null,
      timestamp,
      metadata,
      previousHash,
      currentHash,
    });

    await AuditChainState.updateOne(
      { _id: STATE_DOC_ID },
      {
        $set: {
          lastSequence: sequence,
          lastHash: currentHash,
          lockUntil: null,
        },
      }
    );

    return created;
  } catch (err) {
    await releaseChainLock().catch(() => {});
    throw err;
  }
}

/**
 * Concurrency-safe, hash-chained audit append.
 * Uses MongoDB transaction when supported, or serialized mutex + DB lease lock otherwise.
 */
export function appendAuditLog(event, session = null) {
  if (session) {
    return appendWithSession(event, session);
  }

  const run = inProcessQueue.then(async () => {
    if (isTransactionSupported()) {
      const txSession = await mongoose.startSession();
      try {
        let createdLog = null;
        await txSession.withTransaction(async () => {
          createdLog = await appendWithSession(event, txSession);
        });
        return createdLog;
      } finally {
        await txSession.endSession();
      }
    }
    return appendStandalone(event);
  });

  // Keep queue alive even if one append fails
  inProcessQueue = run.catch(() => {});
  return run;
}

/**
 * Verifies the entire hash chain against genesis hash, sequence continuity, and SHA-256 digests.
 */
export async function verifyAuditChain() {
  const logs = await AuditLog.find({}).sort({ sequence: 1 }).lean();

  let expectedPreviousHash = env.auditGenesisHash;
  let expectedSequence = 1;
  const issues = [];

  for (const entry of logs) {
    if (entry.sequence !== expectedSequence) {
      issues.push({
        sequence: entry.sequence,
        expectedSequence,
        reason: 'Missing or out-of-order audit sequence number',
      });
    }

    if (entry.previousHash !== expectedPreviousHash) {
      issues.push({
        sequence: entry.sequence,
        auditId: entry._id.toString(),
        reason: 'Broken previousHash link',
      });
    }

    const recalculated = computeAuditHash({
      sequence: entry.sequence,
      actorId: entry.actorId,
      action: entry.action,
      documentId: entry.documentId,
      timestamp: entry.timestamp,
      metadata: entry.metadata,
      previousHash: entry.previousHash,
    });

    if (recalculated !== entry.currentHash) {
      issues.push({
        sequence: entry.sequence,
        auditId: entry._id.toString(),
        reason: 'Hash mismatch — audit entry payload was altered',
      });
    }

    expectedPreviousHash = entry.currentHash;
    expectedSequence = entry.sequence + 1;
  }

  return {
    valid: issues.length === 0,
    totalRecords: logs.length,
    genesisHash: env.auditGenesisHash,
    latestHash: logs.length > 0 ? logs[logs.length - 1].currentHash : env.auditGenesisHash,
    issues,
  };
}
