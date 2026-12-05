import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../users/user.model.js';
import { Clinic, ClinicMembership } from '../tenancy/tenancy.models.js';
import { RefreshSession, PasswordReset } from './session.model.js';
import { Appointment } from '../appointments/appointment.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { AuditLog } from '../clinical/clinical.models.js';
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

/**
 * A patient closing their own account.
 * Personal details are removed and the account can never sign in again, but the clinical
 * history (records, prescriptions, lab orders, invoices, past visits) stays with the clinic:
 * a doctor is responsible for keeping it. Upcoming visits are cancelled and their slots freed
 * so a deleted patient does not hold a place in a doctor's day.
 */
export async function closePatientAccount(userId: string, opts: { ipAddress?: string; actorId?: unknown } = {}) {
  const user = await User.findById(userId).select('role isActive');
  if (!user) throw new HttpError(404, 'Account not found');
  if (user.role !== 'patient') throw new HttpError(403, 'Only patient accounts can be closed');
  if (!user.isActive) throw new HttpError(409, 'This account is already closed');

  const now = new Date();
  const memberships = await ClinicMembership.find({ userId: user._id }).select('clinicId').lean();
  const upcoming = await Appointment.find({ patientId: user._id, status: { $in: ['confirmed', 'checked_in'] }, startAt: { $gte: now } }).select('_id timeSlotId').lean();

  for (const appointment of upcoming) {
    const cancelled = await Appointment.findOneAndUpdate(
      { _id: appointment._id, status: { $in: ['confirmed', 'checked_in'] } },
      { $set: { status: 'cancelled', cancelledAt: now, cancellationReason: 'Patient closed their account' } },
      { new: true },
    );
    if (cancelled) {
      await TimeSlot.updateOne({ _id: cancelled.timeSlotId, status: 'booked', appointmentId: cancelled._id }, { $set: { status: 'available' }, $unset: { appointmentId: 1 } });
    }
  }

  await User.updateOne({ _id: user._id }, {
    $set: {
      fullName: 'Deleted patient',
      email: `deleted+${String(user._id)}@deleted.invalid`,
      passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 12),
      isActive: false,
    },
    $unset: { phone: 1 },
    $inc: { tokenVersion: 1 },
  });
  await ClinicMembership.updateMany({ userId: user._id }, { $set: { status: 'suspended' } });
  await PasswordReset.deleteMany({ userId: user._id });
  await revokeAllSessions(user._id);

  for (const membership of memberships) {
    await AuditLog.create({
      clinicId: membership.clinicId,
      actorId: opts.actorId ?? user._id,
      action: 'account_deleted',
      resource: 'user',
      resourceId: String(user._id),
      patientId: user._id,
      details: { cancelledAppointments: upcoming.length },
      ipAddress: opts.ipAddress,
    });
  }
  return { cancelledAppointments: upcoming.length };
}

/** A patient closing their own account: the password proves it is really them. */
export async function deleteOwnAccount(userId: string, password: string, ipAddress?: string) {
  const user = await User.findById(userId).select('+passwordHash isActive role');
  if (!user) throw new HttpError(404, 'Account not found');
  if (user.role !== 'patient') throw new HttpError(403, 'Only patients can close their own account');
  if (!user.isActive) throw new HttpError(409, 'This account is already closed');
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'That password is not correct');
  return closePatientAccount(userId, { ipAddress, actorId: userId });
}
