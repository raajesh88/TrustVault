import bcrypt from 'bcrypt';
import env from '../config/env.js';
import User from '../models/User.js';
import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { appendAuditLog } from '../services/auditService.js';
import { ensureCsrfToken, rotateCsrfToken } from '../middleware/csrf.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { isValidObjectId, loginSchema, registerSchema } from '../utils/validators.js';

// Precomputed dummy hash for constant-time login failure when user does not exist
const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5f0Y2E5e5R6Q7mN9Q0u9yV6nW2y1uK6';

function getCookieClearOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/',
  };
}

export const getCsrfToken = asyncHandler(async (req, res) => {
  const csrfToken = ensureCsrfToken(req);
  await new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });
  res.status(200).json({ csrfToken });
});

export const register = asyncHandler(async (req, res) => {
  const parsed = registerSchema.parse(req.body);

  const existing = await User.findOne({ email: parsed.email }).lean();
  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(parsed.password, env.bcryptRounds);

  const user = await User.create({
    name: parsed.name,
    email: parsed.email,
    passwordHash,
    role: 'user',
  });

  res.status(201).json({
    message: 'Registration successful',
    user: user.toSafeJSON(),
  });
});

export const login = asyncHandler(async (req, res) => {
  const parsed = loginSchema.parse(req.body);

  const user = await User.findOne({ email: parsed.email }).select('+passwordHash');
  const hashToVerify = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
  const passwordMatches = await bcrypt.compare(parsed.password, hashToVerify);

  if (!user || !passwordMatches) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  // Regenerate session ID to prevent session fixation attacks
  await new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });

  req.session.userId = user._id.toString();
  req.session.role = user.role;
  const csrfToken = rotateCsrfToken(req);

  await new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });

  await appendAuditLog({
    actorId: user._id,
    action: AUDIT_ACTIONS.LOGIN_SUCCESS,
    documentId: null,
    metadata: {
      role: user.role,
      userAgent: (req.get('user-agent') || 'unknown').slice(0, 120),
    },
  });

  res.status(200).json({
    message: 'Login successful',
    user: user.toSafeJSON(),
    csrfToken,
  });
});

export const logout = asyncHandler(async (req, res) => {
  await new Promise((resolve) => {
    req.session.destroy(() => resolve());
  });

  res.clearCookie(env.cookieName, getCookieClearOptions());
  res.status(200).json({ message: 'Logged out successfully' });
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  const csrfToken = ensureCsrfToken(req);
  res.status(200).json({
    user: req.user.toSafeJSON(),
    csrfToken,
  });
});

export const getSessionStatus = asyncHandler(async (req, res) => {
  const sessionUserId = req.session?.userId;
  let user = null;

  if (sessionUserId && isValidObjectId(sessionUserId)) {
    user = await User.findById(sessionUserId);
    if (!user) {
      delete req.session.userId;
      delete req.session.role;
    }
  }

  const hadToken = Boolean(req.session?.csrfToken);
  const csrfToken = ensureCsrfToken(req);
  if (!hadToken || (!user && sessionUserId)) {
    await new Promise((resolve, reject) => {
      req.session.save((err) => (err ? reject(err) : resolve()));
    });
  }

  res.status(200).json({
    authenticated: Boolean(user),
    user: user ? user.toSafeJSON() : null,
    csrfToken,
  });
});
