import bcrypt from 'bcryptjs';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { ensureIndexes } from './config/indexes.js';
import { User } from './modules/users/user.model.js';

async function main() {
  await connectDatabase();
  await ensureIndexes();
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') throw new Error('ADMIN_EMAIL is already registered to a non-admin account; choose a different email.');
    console.info('An administrator with this email already exists; no changes made.');
  } else {
    const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
    await User.create({ fullName: env.ADMIN_NAME, email, passwordHash, role: 'admin' });
    console.info(`Administrator created for ${email}`);
  }
  process.exit(0);
}
main().catch((error) => { console.error(error); process.exit(1); });
