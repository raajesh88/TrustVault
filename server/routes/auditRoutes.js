import { Router } from 'express';
import {
  getAuditLogs,
  rejectAuditMutation,
  verifyAuditIntegrity,
} from '../controllers/auditController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getAuditLogs);
router.get('/verify', verifyAuditIntegrity);

// Explicitly block any modification or deletion attempts on audit records
router.post('/', rejectAuditMutation);
router.put('/', rejectAuditMutation);
router.patch('/', rejectAuditMutation);
router.delete('/', rejectAuditMutation);
router.all('/:id', rejectAuditMutation);

export default router;
