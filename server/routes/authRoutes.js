import { Router } from 'express';
import {
  getCsrfToken,
  getCurrentUser,
  login,
  logout,
  register,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { authLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.get('/csrf-token', getCsrfToken);
router.post('/register', authLimiter, verifyCsrf, register);
router.post('/login', authLimiter, verifyCsrf, login);
router.post('/logout', verifyCsrf, logout);
router.get('/me', requireAuth, getCurrentUser);

export default router;
