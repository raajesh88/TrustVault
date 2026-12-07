import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog from '../models/AuditLog.js';
import { asyncHandler } from '../utils/errors.js';

export const getDashboardStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const [ownedDocs, activeOutgoingShares, incomingShares] = await Promise.all([
    Document.find({ ownerId: userId, status: 'active' }).select('_id').lean(),
    Share.find({ ownerId: userId, isActive: true, revokedAt: null })
      .populate('documentId', 'status')
      .lean(),
    Share.find({ recipientId: userId, isActive: true, revokedAt: null })
      .populate('documentId', 'status')
      .lean(),
  ]);

  const validOutgoing = activeOutgoingShares.filter(
    (s) => s.documentId && s.documentId.status === 'active'
  );
  const sharedDocIds = new Set(validOutgoing.map((s) => s.documentId._id.toString()));

  const validIncoming = incomingShares.filter(
    (s) => s.documentId && s.documentId.status === 'active'
  );

  res.status(200).json({
    stats: {
      totalDocumentsOwned: ownedDocs.length,
      documentsSharedWithOthers: sharedDocIds.size,
      documentsSharedWithMe: validIncoming.length,
      activeShares: validOutgoing.length,
    },
  });
});

export const getRecentActivity = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const isAdmin = req.user.role === 'admin';

  let filter = {};
  if (!isAdmin) {
    const ownedDocs = await Document.find({ ownerId: userId }).select('_id').lean();
    const ownedIds = ownedDocs.map((d) => d._id);
    filter = {
      $or: [
        { documentId: { $in: ownedIds } },
        { actorId: userId, documentId: null },
      ],
    };
  }

  const logs = await AuditLog.find(filter)
    .populate('actorId', 'name email')
    .populate('documentId', 'originalName')
    .sort({ timestamp: -1, sequence: -1 })
    .limit(10)
    .lean();

  const activities = logs.map((entry) => ({
    id: entry._id.toString(),
    sequence: entry.sequence,
    action: entry.action,
    timestamp: entry.timestamp,
    metadata: entry.metadata || {},
    actor: entry.actorId
      ? {
          id: entry.actorId._id.toString(),
          name: entry.actorId.name,
          email: entry.actorId.email,
        }
      : null,
    document: entry.documentId
      ? {
          id: entry.documentId._id.toString(),
          originalName: entry.documentId.originalName,
        }
      : null,
  }));

  res.status(200).json({ activities });
});
