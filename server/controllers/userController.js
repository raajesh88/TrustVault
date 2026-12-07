import bcrypt from 'bcrypt';
import env from '../config/env.js';
import User from '../models/User.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { updateProfileSchema } from '../utils/validators.js';

export const getProfile = asyncHandler(async (req, res) => {
  res.status(200).json({
    user: req.user.toSafeJSON(),
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const parsed = updateProfileSchema.parse(req.body);
  const user = await User.findById(req.user._id).select('+passwordHash');

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (parsed.name) {
    user.name = parsed.name;
  }

  if (parsed.newPassword) {
    const validCurrent = await bcrypt.compare(parsed.currentPassword, user.passwordHash);
    if (!validCurrent) {
      throw new AppError('Current password is incorrect', 401, 'INVALID_PASSWORD');
    }
    user.passwordHash = await bcrypt.hash(parsed.newPassword, env.bcryptRounds);
  }

  await user.save();

  res.status(200).json({
    message: 'Profile updated successfully',
    user: user.toSafeJSON(),
  });
});
