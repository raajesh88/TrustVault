import { Router } from 'express';
import {
  getCsrfToken,
  getCurrentUser,
  getSessionStatus,
  login,
  logout,
  register,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { createAuthLimiter } from '../middleware/rateLimit.js';

export function createAuthRouter() {
  const router = Router();
  const authLimiter = createAuthLimiter();

  router.get('/csrf-token', getCsrfToken);
  router.get('/session', getSessionStatus);
  router.post('/register', authLimiter, verifyCsrf, register);
  router.post('/login', authLimiter, verifyCsrf, login);
  router.post('/logout', verifyCsrf, logout);
  router.get('/me', requireAuth, getCurrentUser);

  return router;
}

export default createAuthRouter;
