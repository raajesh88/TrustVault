import { Router } from 'express';
import { listOwnedDocuments, uploadDocument } from '../controllers/documentController.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { uploadSingleDocument } from '../middleware/upload.js';

const router = Router();

router.use(requireAuth);

router.post('/upload', verifyCsrf, uploadSingleDocument, uploadDocument);
router.get('/owned', listOwnedDocuments);

export default router;
