import crypto from 'crypto';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { appendAuditLog } from '../services/auditService.js';
import {
  deletePrivateObject,
  getPrivateObjectStream,
  uploadPrivateObject,
} from '../services/storageService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { validateUploadedFile } from '../utils/fileValidation.js';

function buildContentDisposition(dispositionType, filename) {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\;]/g, '_');
  const utf8Encoded = encodeURIComponent(filename).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${dispositionType}; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`;
}

function setSecurityStreamHeaders(res, doc, dispositionType) {
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', buildContentDisposition(dispositionType, doc.originalName));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (dispositionType === 'inline') {
    // Prevent execution of any embedded scripts if opened directly in browser
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  }
}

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
    revokedAt: null,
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

export const listSharedWithMe = asyncHandler(async (req, res) => {
  const shares = await Share.find({
    recipientId: req.user._id,
    isActive: true,
    revokedAt: null,
  })
    .populate('documentId', 'originalName mimeType size status createdAt')
    .populate('ownerId', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  const items = shares
    .filter((s) => s.documentId && s.documentId.status === 'active')
    .map((share) => ({
      shareId: share._id.toString(),
      documentId: share.documentId._id.toString(),
      originalName: share.documentId.originalName,
      mimeType: share.documentId.mimeType,
      size: share.documentId.size,
      permission: share.permission,
      isActive: share.isActive,
      sharedAt: share.createdAt,
      owner: share.ownerId
        ? {
            id: share.ownerId._id.toString(),
            name: share.ownerId.name,
            email: share.ownerId.email,
          }
        : null,
    }));

  res.status(200).json({ documents: items });
});

export const getDocumentMetadata = asyncHandler(async (req, res) => {
  const doc = req.document;
  res.status(200).json({
    document: doc.toSafeJSON(),
    access: {
      isOwner: req.docAccess.isOwner,
      permission: req.docAccess.permission,
    },
  });
});

export const viewDocument = asyncHandler(async (req, res) => {
  const doc = req.document;
  const stream = await getPrivateObjectStream(doc.storageKey);

  await appendAuditLog({
    actorId: req.user._id,
    action: AUDIT_ACTIONS.DOCUMENT_VIEW,
    documentId: doc._id,
    metadata: {
      originalName: doc.originalName,
      viaShare: !req.docAccess.isOwner,
      permission: req.docAccess.permission,
    },
  });

  setSecurityStreamHeaders(res, doc, 'inline');
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to stream document', code: 'STREAM_ERROR' });
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
});

export const downloadDocument = asyncHandler(async (req, res) => {
  const doc = req.document;
  const stream = await getPrivateObjectStream(doc.storageKey);

  await appendAuditLog({
    actorId: req.user._id,
    action: AUDIT_ACTIONS.DOCUMENT_DOWNLOAD,
    documentId: doc._id,
    metadata: {
      originalName: doc.originalName,
      viaShare: !req.docAccess.isOwner,
      permission: req.docAccess.permission,
    },
  });

  setSecurityStreamHeaders(res, doc, 'attachment');
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to stream document', code: 'STREAM_ERROR' });
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
});

export const deleteDocument = asyncHandler(async (req, res) => {
  const doc = req.document;
  const now = new Date();

  await deletePrivateObject(doc.storageKey);

  doc.status = 'deleted';
  await doc.save();

  await Share.updateMany(
    { documentId: doc._id, isActive: true },
    { $set: { isActive: false, revokedAt: now } }
  );

  await appendAuditLog({
    actorId: req.user._id,
    action: req.docAccess.isAdminOverride
      ? AUDIT_ACTIONS.ADMIN_ACTION
      : AUDIT_ACTIONS.DOCUMENT_DELETE,
    documentId: doc._id,
    metadata: {
      originalName: doc.originalName,
      adminOverride: req.docAccess.isAdminOverride,
      operation: 'DOCUMENT_DELETE',
    },
  });

  res.status(200).json({ message: 'Document deleted successfully' });
});
