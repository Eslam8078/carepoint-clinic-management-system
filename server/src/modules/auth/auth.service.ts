import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../users/user.model.js';
import { Clinic, ClinicMembership } from '../tenancy/tenancy.models.js';
import { env } from '../../config/env.js';
import { HttpError } from '../../utils/httpError.js';

const dummyPasswordHash = bcrypt.hashSync('carepoint-invalid-account-probe', 12);

function publicUser(user: any) {
  return {
    id: String(user._id),
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isPlatformAdmin: Boolean(user.isPlatformAdmin),
    preferredLanguage: user.preferredLanguage,
  };
}

function signToken(user: any) {
  return jwt.sign({ sub: String(user._id), ver: user.tokenVersion ?? 0 }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function register(input: { fullName: string; email: string; password: string; phone?: string; clinicId?: string }) {
  const email = input.email.trim().toLowerCase();
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');
  if (input.clinicId && !(await Clinic.exists({ _id: input.clinicId, status: 'active' }))) throw new HttpError(404, 'Clinic not found');
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    const user = await User.create({
      fullName: input.fullName,
      email,
      phone: input.phone,
      passwordHash,
      role: 'patient',
    });
    if (input.clinicId) await ClinicMembership.create({ userId: user._id, clinicId: input.clinicId, role: 'patient', status: 'active' });
    return { user: publicUser(user), token: signToken(user), memberships: await membershipsOf(String(user._id)) };
  } catch (error: any) {
    if (error?.code === 11000) throw new HttpError(409, 'An account with this email already exists');
    throw error;
  }
}

export async function login(emailInput: string, password: string) {
  const user = await User.findOne({ email: emailInput.trim().toLowerCase() }).select('+passwordHash');
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? dummyPasswordHash);
  if (!user || !passwordMatches || !user.isActive) {
    throw new HttpError(401, 'Email or password is incorrect');
  }
  return { user: publicUser(user), token: signToken(user), memberships: await membershipsOf(String(user._id)) };
}

export async function membershipsOf(userId: string) {
  const rows = await ClinicMembership.find({ userId, status: 'active' }).populate('clinicId', 'name slug timezone status').lean();
  return rows.filter((m: any) => m.clinicId?.status === 'active').map((m: any) => ({ clinicId: String(m.clinicId._id), clinicName: m.clinicId.name, timezone: m.clinicId.timezone, role: m.role }));
}
