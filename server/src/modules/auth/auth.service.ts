import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../users/user.model.js';
import { Clinic, ClinicMembership } from '../tenancy/tenancy.models.js';
import { RefreshSession, PasswordReset } from './session.model.js';
import { sendMail } from './mailer.js';
import { env } from '../../config/env.js';
import { HttpError } from '../../utils/httpError.js';

const dummyPasswordHash = bcrypt.hashSync('carepoint-invalid-account-probe', 12);
export const REFRESH_COOKIE = 'cp_rt';
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function publicUser(user: any) {
  return {
    id: String(user._id), fullName: user.fullName, email: user.email, phone: user.phone, role: user.role,
    isPlatformAdmin: Boolean(user.isPlatformAdmin), preferredLanguage: user.preferredLanguage,
  };
}

function signAccessToken(user: any, familyId: string) {
  return jwt.sign({ sub: String(user._id), sid: familyId, ver: user.tokenVersion ?? 0 }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function membershipsOf(userId: string) {
  const rows = await ClinicMembership.find({ userId, status: 'active' }).populate('clinicId', 'name slug timezone status').lean();
  return rows.filter((m: any) => m.clinicId?.status === 'active').map((m: any) => ({ clinicId: String(m.clinicId._id), clinicName: m.clinicId.name, timezone: m.clinicId.timezone, role: m.role }));
}

export interface ClientInfo { ip?: string; userAgent?: string }

/** Issues a refresh token (opaque, random, stored hashed) in a session family. */
async function issueRefreshToken(userId: unknown, familyId: string, client: ClientInfo) {
  const token = randomBytes(48).toString('base64url');
  await RefreshSession.create({
    userId, familyId, tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 86400_000),
    ipAddress: client.ip, userAgent: client.userAgent?.slice(0, 300),
  });
  return token;
}

async function startSession(user: any, client: ClientInfo) {
  const familyId = randomUUID();
  const refreshToken = await issueRefreshToken(user._id, familyId, client);
  return { token: signAccessToken(user, familyId), refreshToken, memberships: await membershipsOf(String(user._id)) };
}

export async function register(input: { fullName: string; email: string; password: string; phone?: string; clinicId?: string }, client: ClientInfo = {}) {
  const email = input.email.trim().toLowerCase();
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');
  if (input.clinicId && !(await Clinic.exists({ _id: input.clinicId, status: 'active' }))) throw new HttpError(404, 'Clinic not found');
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    const user = await User.create({ fullName: input.fullName, email, phone: input.phone, passwordHash, role: 'patient' });
    if (input.clinicId) await ClinicMembership.create({ userId: user._id, clinicId: input.clinicId, role: 'patient', status: 'active' });
    return { user: publicUser(user), ...(await startSession(user, client)) };
  } catch (error: any) {
    if (error?.code === 11000) throw new HttpError(409, 'An account with this email already exists');
    throw error;
  }
}

export async function login(emailInput: string, password: string, client: ClientInfo = {}) {
  const user = await User.findOne({ email: emailInput.trim().toLowerCase() }).select('+passwordHash');
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? dummyPasswordHash);
  if (!user || !passwordMatches || !user.isActive) throw new HttpError(401, 'Email or password is incorrect');
  return { user: publicUser(user), ...(await startSession(user, client)) };
}

/**
 * Rotates a refresh token. A token that was already rotated or revoked is REUSE: the whole session family is revoked,
 * because either the legitimate user or an attacker holds a stolen copy.
 */
export async function refresh(presented: string | undefined, client: ClientInfo = {}) {
  if (!presented) throw new HttpError(401, 'Refresh token is missing');
  const hash = sha256(presented);
  const now = new Date();
  const claimed = await RefreshSession.findOneAndUpdate(
    { tokenHash: hash, usedAt: { $exists: false }, revokedAt: { $exists: false }, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { new: true },
  );
  if (!claimed) {
    const existing = await RefreshSession.findOne({ tokenHash: hash }).lean();
    if (existing && (existing.usedAt || existing.revokedAt)) {
      const justRotated = existing.usedAt && !existing.revokedAt && now.getTime() - existing.usedAt.getTime() < 5000; // parallel tabs
      if (!justRotated) await RefreshSession.updateMany({ familyId: existing.familyId, revokedAt: { $exists: false } }, { $set: { revokedAt: now } });
    }
    throw new HttpError(401, 'Session expired. Please sign in again.');
  }
  const user = await User.findById(claimed.userId).select('_id fullName email phone role isActive tokenVersion isPlatformAdmin preferredLanguage');
  if (!user || !user.isActive) {
    await RefreshSession.updateMany({ familyId: claimed.familyId }, { $set: { revokedAt: now } });
    throw new HttpError(401, 'Account is unavailable');
  }
  const refreshToken = await issueRefreshToken(user._id, claimed.familyId, client);
  return { user: publicUser(user), token: signAccessToken(user, claimed.familyId), refreshToken, memberships: await membershipsOf(String(user._id)) };
}

export async function revokeFamily(familyId: string | undefined) {
  if (!familyId) return;
  await RefreshSession.updateMany({ familyId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
}
export async function revokeAllSessions(userId: unknown) {
  await RefreshSession.updateMany({ userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
}
export async function sessionActive(userId: string, familyId: string) {
  return Boolean(await RefreshSession.exists({ userId, familyId, revokedAt: { $exists: false } }));
}
export function familyFromRefreshToken(token: string | undefined) {
  return token ? RefreshSession.findOne({ tokenHash: sha256(token) }).select('familyId').lean().then((r) => r?.familyId) : Promise.resolve(undefined);
}

/** Always succeeds from the caller's point of view so account existence cannot be probed. */
export async function requestPasswordReset(emailInput: string) {
  const user = await User.findOne({ email: emailInput.trim().toLowerCase(), isActive: true }).select('_id email fullName');
  if (!user) return;
  const token = randomBytes(32).toString('base64url');
  await PasswordReset.create({ userId: user._id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) });
  const base = env.APP_ORIGIN ?? env.CLIENT_ORIGIN;
  await sendMail({ to: user.email, subject: 'Reset your Carepoint password', text: `Hello ${user.fullName},\n\nUse this link within 1 hour to choose a new password:\n${base}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this email.` });
}

export async function resetPassword(token: string, newPassword: string) {
  const record = await PasswordReset.findOneAndUpdate(
    { tokenHash: sha256(token), usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
  );
  if (!record) throw new HttpError(400, 'This reset link is invalid or has expired');
  const user = await User.findById(record.userId).select('+passwordHash tokenVersion isActive');
  if (!user || !user.isActive) throw new HttpError(400, 'This reset link is invalid or has expired');
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();
  await revokeAllSessions(user._id);
  await PasswordReset.updateMany({ userId: user._id, usedAt: { $exists: false } }, { $set: { usedAt: new Date() } });
  return String(user._id);
}
