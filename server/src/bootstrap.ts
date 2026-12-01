import bcrypt from 'bcryptjs';
import { env } from './config/env.js';
import { User } from './modules/users/user.model.js';

/** Creates or confirms the platform administrator from ADMIN_* env. Idempotent; never changes an existing password. */
export async function ensurePlatformAdmin(): Promise<'created' | 'promoted' | 'exists'> {
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') throw new Error('ADMIN_EMAIL is already registered to a non-admin account; choose a different email.');
    if (existing.isPlatformAdmin) return 'exists';
    existing.isPlatformAdmin = true; await existing.save(); return 'promoted';
  }
  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
  await User.create({ fullName: env.ADMIN_NAME, email, passwordHash, role: 'admin', isPlatformAdmin: true });
  return 'created';
}
