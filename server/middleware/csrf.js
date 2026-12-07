import crypto from 'crypto';
import { AppError } from '../utils/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function ensureCsrfToken(req) {
  if (!req.session) {
    throw new AppError('Session subsystem unavailable', 500, 'SESSION_ERROR');
  }
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  return req.session.csrfToken;
}

export function rotateCsrfToken(req) {
  if (!req.session) {
    throw new AppError('Session subsystem unavailable', 500, 'SESSION_ERROR');
  }
  req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}

/**
 * Synchronizer-token CSRF protection bound to the server-side Express session.
 * All state-changing methods must present matching X-CSRF-Token header.
 */
export function verifyCsrf(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const expected = req.session?.csrfToken;
  const provided = req.get('x-csrf-token');

  if (!expected || !provided || typeof provided !== 'string') {
    return next(new AppError('Invalid or missing CSRF token', 403, 'CSRF_INVALID'));
  }

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return next(new AppError('Invalid or missing CSRF token', 403, 'CSRF_INVALID'));
  }

  return next();
}
