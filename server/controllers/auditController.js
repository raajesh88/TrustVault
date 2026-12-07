import AuditLog, { AUDIT_ACTIONS } from '../models/AuditLog.js';
import Document from '../models/Document.js';
import User from '../models/User.js';
import { verifyAuditChain } from '../services/auditService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { isValidObjectId } from '../utils/validators.js';

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const getAuditLogs = asyncHandler(async (req, res) => {
  const {
    action = '',
    documentId = '',
    search = '',
    sort = 'desc',
    page = '1',
    limit = '20',
  } = req.query;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const sortDirection = sort === 'asc' ? 1 : -1;

  const isAdmin = req.user.role === 'admin';
  const query = {};

  if (documentId) {
    if (!isValidObjectId(documentId)) {
      throw new AppError('Invalid document ID', 400, 'INVALID_DOCUMENT_ID');
    }
    const targetDoc = await Document.findById(documentId).lean();
    if (!targetDoc) {
      throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
    }
    if (!isAdmin && targetDoc.ownerId.toString() !== req.user._id.toString()) {
      throw new AppError(
        'Only the document owner or an administrator can access these audit logs',
        403,
        'FORBIDDEN'
      );
    }
    query.documentId = targetDoc._id;
  } else if (!isAdmin) {
    const ownedDocs = await Document.find({ ownerId: req.user._id }).select('_id').lean();
    const ownedIds = ownedDocs.map((d) => d._id);
    query.$or = [
      { documentId: { $in: ownedIds } },
      { actorId: req.user._id, documentId: null },
    ];
  }

  if (action) {
    if (!Object.values(AUDIT_ACTIONS).includes(action)) {
      throw new AppError('Invalid audit action filter', 400, 'INVALID_FILTER');
    }
    query.action = action;
  }

  if (search && typeof search === 'string' && search.trim()) {
    const safeRegex = new RegExp(escapeRegex(search.trim().slice(0, 100)), 'i');
    const [matchingUsers, matchingDocs] = await Promise.all([
      User.find({ $or: [{ name: safeRegex }, { email: safeRegex }] })
        .select('_id')
        .lean(),
      Document.find({ originalName: safeRegex }).select('_id').lean(),
    ]);

    const userIds = matchingUsers.map((u) => u._id);
    const docIds = matchingDocs.map((d) => d._id);

    const searchOr = [
      { action: safeRegex },
      { actorId: { $in: userIds } },
      { documentId: { $in: docIds } },
    ];

    if (query.$or) {
      query.$and = [{ $or: query.$or }, { $or: searchOr }];
      delete query.$or;
    } else {
      query.$or = searchOr;
    }
  }

  const [total, logs] = await Promise.all([
    AuditLog.countDocuments(query),
    AuditLog.find(query)
      .populate('actorId', 'name email role')
      .populate('documentId', 'originalName status')
      .sort({ timestamp: sortDirection, sequence: sortDirection })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
  ]);

  const formatted = logs.map((entry) => ({
    id: entry._id.toString(),
    sequence: entry.sequence,
    action: entry.action,
    timestamp: entry.timestamp,
    metadata: entry.metadata || {},
    previousHash: entry.previousHash,
    currentHash: entry.currentHash,
    actor: entry.actorId
      ? {
          id: entry.actorId._id.toString(),
          name: entry.actorId.name,
          email: entry.actorId.email,
          role: entry.actorId.role,
        }
      : null,
    document: entry.documentId
      ? {
          id: entry.documentId._id.toString(),
          originalName: entry.documentId.originalName,
          status: entry.documentId.status,
        }
      : null,
  }));

  res.status(200).json({
    logs: formatted,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

export const verifyAuditIntegrity = asyncHandler(async (req, res) => {
  const result = await verifyAuditChain();
  const isAdmin = req.user.role === 'admin';

  res.status(200).json({
    valid: result.valid,
    totalRecords: result.totalRecords,
    genesisHash: result.genesisHash,
    latestHash: result.latestHash,
    verifiedAt: new Date().toISOString(),
    issues: isAdmin
      ? result.issues
      : result.issues.map((i) => ({
          sequence: i.sequence,
          reason: i.reason,
        })),
  });
});

export function rejectAuditMutation(_req, res) {
  res.status(405).json({
    error: 'Audit logs are strictly append-only and cannot be modified or deleted',
    code: 'AUDIT_IMMUTABLE',
  });
}
