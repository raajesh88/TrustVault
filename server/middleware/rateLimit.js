import rateLimit from 'express-rate-limit';
import env from '../config/env.js';

export function createAuthLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: () => Number(process.env.AUTH_RATE_LIMIT_MAX || (env.isTest ? 200 : 20)),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many authentication attempts. Please try again later.',
      code: 'RATE_LIMITED',
    },
  });
}

export function createApiLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: () => Number(process.env.API_RATE_LIMIT_MAX || (env.isTest ? 2000 : 300)),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests. Please slow down and try again.',
      code: 'RATE_LIMITED',
    },
  });
}
