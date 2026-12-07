import User from '../models/User.js';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog, { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { appendAuditLog, verifyAuditChain } from '../services/auditService.js';
import { asyncHandler } from '../utils/errors.js';

export const getAdminOverview = asyncHandler(async (req, res) => {
  const [totalUsers, totalDocuments, totalActiveShares, totalAuditLogs, chain] = await Promise.all([
    User.countDocuments({}),
    Document.countDocuments({ status: 'active' }),
    Share.countDocuments({ isActive: true, revokedAt: null }),
    AuditLog.countDocuments({}),
    verifyAuditChain(),
  ]);

  await appendAuditLog({
    actorId: req.user._id,
    action: AUDIT_ACTIONS.ADMIN_ACTION,
    documentId: null,
    metadata: {
      operation: 'VIEW_SYSTEM_OVERVIEW',
    },
  });

  res.status(200).json({
    overview: {
      totalUsers,
      totalDocuments,
      totalActiveShares,
      totalAuditLogs,
      auditChainValid: chain.valid,
    },
  });
});

export const listAllDocumentsForAdmin = asyncHandler(async (req, res) => {
  const docs = await Document.find({ status: 'active' })
    .populate('ownerId', 'name email')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  await appendAuditLog({
    actorId: req.user._id,
    action: AUDIT_ACTIONS.ADMIN_ACTION,
    documentId: null,
    metadata: {
      operation: 'LIST_ALL_DOCUMENTS_METADATA',
      count: docs.length,
    },
  });

  res.status(200).json({
    documents: docs.map((d) => ({
      id: d._id.toString(),
      originalName: d.originalName,
      mimeType: d.mimeType,
      size: d.size,
      status: d.status,
      createdAt: d.createdAt,
      owner: d.ownerId
        ? {
            id: d.ownerId._id.toString(),
            name: d.ownerId.name,
            email: d.ownerId.email,
          }
        : null,
    })),
  });
});
