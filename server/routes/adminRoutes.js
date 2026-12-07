import { Router } from 'express';
import { getAdminOverview, listAllDocumentsForAdmin } from '../controllers/adminController.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/overview', getAdminOverview);
router.get('/documents', listAllDocumentsForAdmin);

export default router;
