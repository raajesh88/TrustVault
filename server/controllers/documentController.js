import crypto from 'crypto';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { appendAuditLog } from '../services/auditService.js';
import { deletePrivateObject, uploadPrivateObject } from '../services/storageService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { validateUploadedFile } from '../utils/fileValidation.js';

export const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new AppError('No document file provided', 400, 'FILE_REQUIRED');
  }

  const { canonicalMimeType, canonicalExt, sanitizedName } = validateUploadedFile(req.file);
  const storageKey = `vault/${req.user._id.toString()}/${crypto.randomUUID()}${canonicalExt}`;

  await uploadPrivateObject(storageKey, req.file.buffer, canonicalMimeType);

  let doc;
  try {
    doc = await Document.create({
      originalName: sanitizedName,
      storageKey,
      ownerId: req.user._id,
      mimeType: canonicalMimeType,
      size: req.file.buffer.length,
      status: 'active',
    });

    await appendAuditLog({
      actorId: req.user._id,
      action: AUDIT_ACTIONS.DOCUMENT_UPLOAD,
      documentId: doc._id,
      metadata: {
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        size: doc.size,
      },
    });
  } catch (err) {
    // Roll back orphan object & document record if metadata or audit write fails
    await deletePrivateObject(storageKey).catch(() => {});
    if (doc?._id) {
      await Document.deleteOne({ _id: doc._id }).catch(() => {});
    }
    throw err;
  }

  res.status(201).json({
    message: 'Document uploaded securely',
    document: doc.toSafeJSON(),
  });
});

export const listOwnedDocuments = asyncHandler(async (req, res) => {
  const docs = await Document.find({ ownerId: req.user._id, status: 'active' })
    .sort({ createdAt: -1 })
    .lean();

  const docIds = docs.map((d) => d._id);
  const activeShares = await Share.find({
    documentId: { $in: docIds },
    isActive: true,
  })
    .populate('recipientId', 'name email')
    .lean();

  const sharesByDoc = new Map();
  for (const share of activeShares) {
    const key = share.documentId.toString();
    if (!sharesByDoc.has(key)) {
      sharesByDoc.set(key, []);
    }
    sharesByDoc.get(key).push({
      id: share._id.toString(),
      permission: share.permission,
      createdAt: share.createdAt,
      recipient: share.recipientId
        ? {
            id: share.recipientId._id.toString(),
            name: share.recipientId.name,
            email: share.recipientId.email,
          }
        : null,
    });
  }

  const formatted = docs.map((doc) => {
    const docShares = sharesByDoc.get(doc._id.toString()) || [];
    return {
      id: doc._id.toString(),
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      size: doc.size,
      status: doc.status,
      createdAt: doc.createdAt,
      activeShareCount: docShares.length,
      sharingStatus: docShares.length > 0 ? 'Shared' : 'Private',
      activeShares: docShares,
    };
  });

  res.status(200).json({ documents: formatted });
});
