import { Router, type Request, type Response } from 'express';
import { env } from '../../config/env.js';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { User } from '../users/user.model.js';
import mongoose from 'mongoose';
import { AuditLog } from '../clinical/clinical.models.js';
import { HttpError } from '../../utils/httpError.js';
import { authenticate } from '../../middleware/authenticate.js';
import { isMailConfigured, mailStatus } from './mailer.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { z } from 'zod';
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

const clientInfo = (req: Request) => ({ ip: req.ip, userAgent: req.header('user-agent') });
const cookieOptions = () => ({ httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/api/v1/auth', maxAge: env.REFRESH_TOKEN_DAYS * 86400_000 });
function sendSession(res: Response, status: number, result: { refreshToken: string } & Record<string, unknown>) {
  const { refreshToken, ...body } = result;
  res.cookie(authService.REFRESH_COOKIE, refreshToken, cookieOptions());
  res.status(status).json({ data: body });
}
/** CSRF defence for cookie-authenticated endpoints: custom header (forces a CORS preflight) plus Origin check. */
function csrfGuard(req: Request) {
  if (req.header('x-requested-with') !== 'carepoint') throw new HttpError(403, 'Missing CSRF header');
  const origin = req.header('origin');
  if (origin && origin !== env.CLIENT_ORIGIN) throw new HttpError(403, 'Origin not allowed');
}

authRouter.post('/register', registrationLimiter, asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  sendSession(res, 201, await authService.register(input, clientInfo(req)));
}));

authRouter.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const input = loginSchema.parse(req.body);
  sendSession(res, 200, await authService.login(input.email, input.password, clientInfo(req)));
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  csrfGuard(req);
  try {
    sendSession(res, 200, await authService.refresh(req.cookies?.[authService.REFRESH_COOKIE], clientInfo(req)));
  } catch (error) {
    res.clearCookie(authService.REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });
    throw error;
  }
}));

const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: { message: 'Too many requests. Please try again later.' } } });
authRouter.post('/password-reset/request', resetLimiter, asyncHandler(async (req, res) => {
  const { email } = z.object({ email: z.string().trim().email('Enter a valid email address').max(254) }).strict().parse(req.body);
  // Say so plainly instead of pretending a link went out when no mail can be sent at all.
  const mail = mailStatus();
  if (mail.configured && mail.delivery === 'failing') {
    return void res.status(503).json({ error: { message: 'Email delivery is failing for this clinic right now, so a reset link cannot be sent. Ask your clinic to send you a reset link from the staff side.', reason: 'delivery_failing', requestId: req.requestId } });
  }
  if (!isMailConfigured()) {
    const status = mail;
    return void res.status(503).json({
      error: {
        message: status.reason === 'sender_address_not_set'
          ? 'Email reset is not available yet because the clinic has no verified sender address. Ask your clinic to send you a reset link from the staff side.'
          : 'Email reset is not available yet because this clinic has no mail delivery set up. Ask your clinic to send you a reset link from the staff side.',
        reason: status.reason,
        requestId: req.requestId,
      },
    });
  }
  try { await authService.requestPasswordReset(email); } catch (error) { console.error('Password reset email failed', error instanceof Error ? error.message : error); }
  res.status(202).json({ data: { message: 'If an account exists for this email, a reset link has been sent.' } });
}));
authRouter.post('/password-reset/confirm', resetLimiter, asyncHandler(async (req, res) => {
  const input = z.object({ token: z.string().min(20).max(200), newPassword: registerSchema.shape.password }).strict().parse(req.body);
  const userId = await authService.resetPassword(input.token, input.newPassword);
  await AuditLog.create({ actorId: userId, action: 'password_reset', resource: 'user_credentials', resourceId: userId, ipAddress: req.ip });
  res.json({ data: { message: 'Password updated. Please sign in.' } });
}));

authRouter.post('/logout', authenticate, asyncHandler(async (req, res) => {
  await authService.revokeFamily(req.auth!.sessionId);
  await AuditLog.create({ actorId: req.auth!.userId, action: 'logout', resource: 'user_session', resourceId: req.auth!.sessionId, ipAddress: req.ip });
  res.clearCookie(authService.REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });
  res.json({ data: { message: 'Signed out successfully' } });
}));

authRouter.get('/me', authenticate, asyncHandler(async (req, res) => {
  const user = await User.findById(req.auth!.userId).select('fullName email phone role isPlatformAdmin preferredLanguage createdAt');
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

authRouter.post('/delete-account', authenticate, asyncHandler(async (req, res) => {
  const { password } = z.object({ password: z.string().min(1, 'Enter your password').max(128) }).strict().parse(req.body);
  const result = await authService.deleteOwnAccount(String(req.auth!.userId), password, req.ip);
  res.clearCookie(authService.REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });
  res.json({ data: { message: 'Your account has been closed.', cancelledAppointments: result.cancelledAppointments } });
}));

authRouter.patch('/me/password', authenticate, asyncHandler(async (req, res) => {
  const input = passwordChangeSchema.parse(req.body);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const user = await User.findById(req.auth!.userId).select('+passwordHash').session(session);
      if (!user || !user.isActive) throw new HttpError(404, 'Account not found');
      if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) throw new HttpError(400, 'Current password is incorrect');
      user.passwordHash = await bcrypt.hash(input.newPassword, 12);
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await user.save({ session });
      await authService.revokeAllSessions(user._id);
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
