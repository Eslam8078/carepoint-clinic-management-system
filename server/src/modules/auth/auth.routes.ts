import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { User } from '../users/user.model.js';
import mongoose from 'mongoose';
import { AuditLog } from '../clinical/clinical.models.js';
import { HttpError } from '../../utils/httpError.js';
import { authenticate } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { registerSchema, loginSchema, profileUpdateSchema, passwordChangeSchema } from './auth.schemas.js';
import * as authService from './auth.service.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: { message: 'Too many sign-in attempts. Please try again later.' } },
});

const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many registration attempts. Please try again later.' } },
});

authRouter.post('/register', registrationLimiter, asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  const result = await authService.register(input);
  res.status(201).json({ data: result });
}));

authRouter.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const input = loginSchema.parse(req.body);
  const result = await authService.login(input.email, input.password);
  res.json({ data: result });
}));


authRouter.post('/logout', authenticate, asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const user = await User.findOneAndUpdate(
        { _id: req.auth!.userId, isActive: true },
        { $inc: { tokenVersion: 1 } },
        { new: true, session },
      ).select('_id');
      if (!user) throw new HttpError(401, 'Account is unavailable');
      await AuditLog.create([{
        actorId: user._id,
        action: 'logout',
        resource: 'user_session',
        resourceId: String(user._id),
        ipAddress: req.ip,
      }], { session });
    });
    res.json({ data: { message: 'Signed out successfully' } });
  } finally {
    await session.endSession();
  }
}));

authRouter.get('/me', authenticate, asyncHandler(async (req, res) => {
  const user = await User.findById(req.auth!.userId).select('fullName email phone role preferredLanguage createdAt');
  res.json({ data: { ...user?.toObject(), memberships: await authService.membershipsOf(req.auth!.userId) } });
}));


authRouter.patch('/me', authenticate, asyncHandler(async (req, res) => {
  const input = profileUpdateSchema.parse(req.body);
  const session = await mongoose.startSession();
  try {
    let updated: unknown;
    await session.withTransaction(async () => {
      const user = await User.findById(req.auth!.userId).session(session);
      if (!user || !user.isActive) throw new HttpError(404, 'Account not found');
      if (input.fullName !== undefined) user.fullName = input.fullName;
      if (input.phone !== undefined) user.phone = input.phone;
      if (input.preferredLanguage !== undefined) user.preferredLanguage = input.preferredLanguage;
      await user.save({ session });
      await AuditLog.create([{
        actorId: user._id,
        action: 'profile_updated',
        resource: 'user_profile',
        resourceId: String(user._id),
        details: { changedFields: Object.keys(input) },
        ipAddress: req.ip,
      }], { session });
      updated = { id: String(user._id), fullName: user.fullName, email: user.email, phone: user.phone, role: user.role, preferredLanguage: user.preferredLanguage };
    });
    res.json({ data: updated });
  } finally {
    await session.endSession();
  }
}));

authRouter.patch('/me/password', authenticate, asyncHandler(async (req, res) => {
  const input = passwordChangeSchema.parse(req.body);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const user = await User.findById(req.auth!.userId).select('+passwordHash tokenVersion').session(session);
      if (!user || !user.isActive) throw new HttpError(404, 'Account not found');
      if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) throw new HttpError(400, 'Current password is incorrect');
      user.passwordHash = await bcrypt.hash(input.newPassword, 12);
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await user.save({ session });
      await AuditLog.create([{
        actorId: user._id,
        action: 'password_changed',
        resource: 'user_credentials',
        resourceId: String(user._id),
        ipAddress: req.ip,
      }], { session });
    });
    res.json({ data: { message: 'Password changed. Please sign in again on this device and other sessions.' } });
  } finally {
    await session.endSession();
  }
}));
