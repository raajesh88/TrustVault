import { Router } from 'express';
import { getDashboardStats, getRecentActivity } from '../controllers/dashboardController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/stats', getDashboardStats);
router.get('/recent-activity', getRecentActivity);

export default router;
