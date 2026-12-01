import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../users/user.model.js';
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
    preferredLanguage: user.preferredLanguage,
  };
}

function signToken(user: any) {
  return jwt.sign({ sub: String(user._id), role: user.role, ver: user.tokenVersion ?? 0 }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function register(input: { fullName: string; email: string; password: string; phone?: string }) {
  const email = input.email.trim().toLowerCase();
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    const user = await User.create({
      fullName: input.fullName,
      email,
      phone: input.phone,
      passwordHash,
      role: 'patient',
    });
    return { user: publicUser(user), token: signToken(user) };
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
  return { user: publicUser(user), token: signToken(user) };
}
