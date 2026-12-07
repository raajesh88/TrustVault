import User from '../models/User.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { isValidObjectId } from '../utils/validators.js';

/**
 * Verifies an active server-side session and loads the user from MongoDB on every request.
 */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const sessionUserId = req.session?.userId;
  if (!sessionUserId || !isValidObjectId(sessionUserId)) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  const user = await User.findById(sessionUserId);
  if (!user) {
    // User no longer exists — destroy stale session
    req.session.destroy(() => {});
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  req.user = user;
  next();
});

export function requireAdmin(req, _res, next) {
  if (!req.user) {
    return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
  }
  if (req.user.role !== 'admin') {
    return next(new AppError('Administrator privileges required', 403, 'FORBIDDEN'));
  }
  return next();
}
