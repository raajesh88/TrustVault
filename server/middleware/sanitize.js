import { AppError } from '../utils/errors.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function containsUnsafeKey(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }

  if (Array.isArray(value)) {
    return value.some(containsUnsafeKey);
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || FORBIDDEN_KEYS.has(key)) {
      return true;
    }
    if (containsUnsafeKey(value[key])) {
      return true;
    }
  }
  return false;
}

/**
 * Reject requests containing MongoDB query operators ($...) or prototype-pollution keys.
 */
export function rejectNoSqlInjection(req, _res, next) {
  if (
    containsUnsafeKey(req.body) ||
    containsUnsafeKey(req.query) ||
    containsUnsafeKey(req.params)
  ) {
    return next(new AppError('Invalid characters or operators in request input', 400, 'UNSAFE_INPUT'));
  }
  return next();
}
