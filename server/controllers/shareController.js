import Share, { SHARE_PERMISSIONS } from '../models/Share.js';
import User from '../models/User.js';
import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { appendAuditLog } from '../services/auditService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { isValidObjectId, shareDocumentSchema } from '../utils/validators.js';

export const shareDocument = asyncHandler(async (req, res) => {
  const parsed = shareDocumentSchema.parse(req.body);
  const doc = req.document;

  const recipient = await User.findOne({ email: parsed.recipientEmail });
  if (!recipient) {
    throw new AppError('Recipient account does not exist', 404, 'RECIPIENT_NOT_FOUND');
  }

  if (recipient._id.toString() === doc.ownerId.toString()) {
    throw new AppError('Cannot share a document with yourself', 400, 'SELF_SHARE_NOT_ALLOWED');
  }

  const existingActive = await Share.findOne({
    documentId: doc._id,
    recipientId: recipient._id,
    isActive: true,
    revokedAt: null,
  });

  if (existingActive) {
    throw new AppError(
      'An active share already exists for this recipient',
      409,
      'DUPLICATE_ACTIVE_SHARE'
    );
  }

  const share = await Share.create({
    documentId: doc._id,
    ownerId: doc.ownerId,
    recipientId: recipient._id,
    permission: parsed.permission,
    isActive: true,
    revokedAt: null,
  });

  try {
    await appendAuditLog({
      actorId: req.user._id,
      action: AUDIT_ACTIONS.DOCUMENT_SHARE,
      documentId: doc._id,
      metadata: {
        shareId: share._id.toString(),
        recipientId: recipient._id.toString(),
        recipientEmail: recipient.email,
        permission: share.permission,
      },
    });
  } catch (err) {
    await Share.deleteOne({ _id: share._id }).catch(() => {});
    throw err;
  }

  res.status(201).json({
    message: 'Document shared successfully',
    share: {
      ...share.toSafeJSON(),
      recipient: {
        id: recipient._id.toString(),
        name: recipient.name,
        email: recipient.email,
      },
    },
  });
});

export const listDocumentShares = asyncHandler(async (req, res) => {
  const doc = req.document;

  const shares = await Share.find({ documentId: doc._id })
    .populate('recipientId', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  const formatted = shares.map((s) => ({
    id: s._id.toString(),
    documentId: s.documentId.toString(),
    ownerId: s.ownerId.toString(),
    permission: s.permission,
    isActive: s.isActive,
    createdAt: s.createdAt,
    revokedAt: s.revokedAt,
    recipient: s.recipientId
      ? {
          id: s.recipientId._id.toString(),
          name: s.recipientId.name,
          email: s.recipientId.email,
        }
      : null,
  }));

  res.status(200).json({ shares: formatted });
});

export const updateSharePermission = asyncHandler(async (req, res) => {
  const { shareId } = req.params;
  if (!isValidObjectId(shareId)) {
    throw new AppError('Share record not found', 404, 'SHARE_NOT_FOUND');
  }

  const permission = req.body?.permission;
  if (permission !== SHARE_PERMISSIONS.VIEW && permission !== SHARE_PERMISSIONS.DOWNLOAD) {
    throw new AppError('Permission must be VIEW or DOWNLOAD', 400, 'INVALID_PERMISSION');
  }

  const share = await Share.findOne({
    _id: shareId,
    documentId: req.document._id,
    isActive: true,
    revokedAt: null,
  }).populate('recipientId', 'name email');

  if (!share) {
    throw new AppError('Active share record not found', 404, 'SHARE_NOT_FOUND');
  }

  const previousPermission = share.permission;
  share.permission = permission;
  await share.save();

  await appendAuditLog({
    actorId: req.user._id,
    action: AUDIT_ACTIONS.DOCUMENT_SHARE,
    documentId: req.document._id,
    metadata: {
      shareId: share._id.toString(),
      recipientId: share.recipientId?._id?.toString(),
      recipientEmail: share.recipientId?.email,
      previousPermission,
      permission,
      updated: true,
    },
  });

  res.status(200).json({
    message: 'Share permission updated',
    share: share.toSafeJSON(),
  });
});

export const revokeShare = asyncHandler(async (req, res) => {
  const { shareId } = req.params;
  if (!isValidObjectId(shareId)) {
    throw new AppError('Share record not found', 404, 'SHARE_NOT_FOUND');
  }

  const now = new Date();
  const revoked = await Share.findOneAndUpdate(
    {
      _id: shareId,
      documentId: req.document._id,
      isActive: true,
      revokedAt: null,
    },
    {
      $set: {
        isActive: false,
        revokedAt: now,
      },
    },
    { new: true }
  ).populate('recipientId', 'name email');

  if (!revoked) {
    throw new AppError('Active share record not found', 404, 'SHARE_NOT_FOUND');
  }

  await appendAuditLog({
    actorId: req.user._id,
    action: req.docAccess.isAdminOverride
      ? AUDIT_ACTIONS.ADMIN_ACTION
      : AUDIT_ACTIONS.DOCUMENT_REVOKE,
    documentId: req.document._id,
    metadata: {
      shareId: revoked._id.toString(),
      recipientId: revoked.recipientId?._id?.toString(),
      recipientEmail: revoked.recipientId?.email,
      adminOverride: req.docAccess.isAdminOverride,
      operation: 'DOCUMENT_REVOKE',
    },
  });

  res.status(200).json({
    message: 'Access revoked immediately',
    share: revoked.toSafeJSON(),
  });
});
