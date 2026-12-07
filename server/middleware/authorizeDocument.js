import Document from '../models/Document.js';
import Share, { SHARE_PERMISSIONS } from '../models/Share.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { isValidObjectId } from '../utils/validators.js';

export const DOC_OPERATIONS = Object.freeze({
  VIEW: 'VIEW',
  DOWNLOAD: 'DOWNLOAD',
  OWNER_MANAGE: 'OWNER_MANAGE',
});

/**
 * Centralized server-side document authorization middleware.
 * Queries live database state on every single request (zero permission caching).
 *
 * Verification sequence:
 * 1. User is authenticated (req.user set by requireAuth)
 * 2. Document ID is valid and document exists & is active
 * 3. Check if user is the document owner
 * 4. If allowAdminOverride & user.role === 'admin', authorize administrative management
 * 5. Otherwise, for VIEW/DOWNLOAD, check active non-revoked Share record
 * 6. Verify share is active and not revoked
 * 7. Verify permission level satisfies requested operation
 */
export function authorizeDocumentAccess(
  operation,
  { paramName = 'id', allowAdminOverride = false, selectStorageKey = false } = {}
) {
  return asyncHandler(async (req, _res, next) => {
    // 1. User authenticated?
    if (!req.user?._id) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    // 2. Valid ID & document exists?
    const docId = req.params[paramName];
    if (!isValidObjectId(docId)) {
      throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
    }

    const query = Document.findOne({ _id: docId, status: 'active' });
    if (selectStorageKey) {
      query.select('+storageKey');
    }

    const doc = await query;
    if (!doc) {
      throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
    }

    const userIdStr = req.user._id.toString();
    const isOwner = doc.ownerId.toString() === userIdStr;

    // 3. Owner check
    if (isOwner) {
      req.document = doc;
      req.docAccess = {
        isOwner: true,
        isAdminOverride: false,
        permission: SHARE_PERMISSIONS.DOWNLOAD,
        share: null,
      };
      return next();
    }

    // 4. Explicit admin management override (only where explicitly enabled)
    if (allowAdminOverride && req.user.role === 'admin') {
      req.document = doc;
      req.docAccess = {
        isOwner: false,
        isAdminOverride: true,
        permission: null,
        share: null,
      };
      return next();
    }

    // Owner-only management operations reject non-owners immediately
    if (operation === DOC_OPERATIONS.OWNER_MANAGE) {
      throw new AppError('Only the document owner can perform this action', 403, 'FORBIDDEN');
    }

    // 5. Query live Share record from MongoDB (never cached)
    const share = await Share.findOne({
      documentId: doc._id,
      recipientId: req.user._id,
      isActive: true,
      revokedAt: null,
    });

    // 6. Active & non-revoked check
    if (!share || !share.isActive || share.revokedAt !== null) {
      throw new AppError('You do not have access to this document', 403, 'FORBIDDEN');
    }

    // 7. Permission-level enforcement
    if (operation === DOC_OPERATIONS.DOWNLOAD && share.permission !== SHARE_PERMISSIONS.DOWNLOAD) {
      throw new AppError(
        'Your permission level (VIEW) does not permit downloading this document',
        403,
        'DOWNLOAD_FORBIDDEN'
      );
    }

    if (
      operation === DOC_OPERATIONS.VIEW &&
      share.permission !== SHARE_PERMISSIONS.VIEW &&
      share.permission !== SHARE_PERMISSIONS.DOWNLOAD
    ) {
      throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    req.document = doc;
    req.docAccess = {
      isOwner: false,
      isAdminOverride: false,
      permission: share.permission,
      share,
    };

    return next();
  });
}
