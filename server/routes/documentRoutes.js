import { Router } from 'express';
import {
  deleteDocument,
  downloadDocument,
  getDocumentMetadata,
  listOwnedDocuments,
  listSharedWithMe,
  uploadDocument,
  viewDocument,
} from '../controllers/documentController.js';
import {
  listDocumentShares,
  revokeShare,
  shareDocument,
  updateSharePermission,
} from '../controllers/shareController.js';
import { requireAuth } from '../middleware/auth.js';
import { authorizeDocumentAccess, DOC_OPERATIONS } from '../middleware/authorizeDocument.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { uploadSingleDocument } from '../middleware/upload.js';

const router = Router();

router.use(requireAuth);

router.post('/upload', verifyCsrf, uploadSingleDocument, uploadDocument);
router.get('/owned', listOwnedDocuments);
router.get('/shared-with-me', listSharedWithMe);

router.get('/:id', authorizeDocumentAccess(DOC_OPERATIONS.VIEW), getDocumentMetadata);
router.get(
  '/:id/view',
  authorizeDocumentAccess(DOC_OPERATIONS.VIEW, { selectStorageKey: true }),
  viewDocument
);
router.get(
  '/:id/download',
  authorizeDocumentAccess(DOC_OPERATIONS.DOWNLOAD, { selectStorageKey: true }),
  downloadDocument
);
router.delete(
  '/:id',
  verifyCsrf,
  authorizeDocumentAccess(DOC_OPERATIONS.OWNER_MANAGE, {
    allowAdminOverride: true,
    selectStorageKey: true,
  }),
  deleteDocument
);

router.post(
  '/:id/share',
  verifyCsrf,
  authorizeDocumentAccess(DOC_OPERATIONS.OWNER_MANAGE, { allowAdminOverride: false }),
  shareDocument
);
router.get(
  '/:id/shares',
  authorizeDocumentAccess(DOC_OPERATIONS.OWNER_MANAGE, { allowAdminOverride: true }),
  listDocumentShares
);
router.patch(
  '/:documentId/shares/:shareId',
  verifyCsrf,
  authorizeDocumentAccess(DOC_OPERATIONS.OWNER_MANAGE, {
    paramName: 'documentId',
    allowAdminOverride: false,
  }),
  updateSharePermission
);
router.delete(
  '/:documentId/shares/:shareId',
  verifyCsrf,
  authorizeDocumentAccess(DOC_OPERATIONS.OWNER_MANAGE, {
    paramName: 'documentId',
    allowAdminOverride: true,
  }),
  revokeShare
);

export default router;
