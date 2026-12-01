import path from 'node:path';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { ensureIndexes } from './config/indexes.js';
import { backup, migrate, rollback, validate } from './migrations/001-single-to-multi-tenant.js';

/** Usage: npm run migrate -- <backup|migrate|validate|rollback> */
async function main() {
  const command = process.argv[2];
  await connectDatabase();
  if (command === 'backup') {
    const dir = path.resolve(process.env.BACKUP_DIR ?? `backups/${new Date().toISOString().replace(/[:.]/g, '-')}`);
    console.info(`Backed up ${(await backup(dir)).length} collections to ${dir}`);
  } else if (command === 'migrate') {
    if (!process.env.MIGRATION_BACKUP_CONFIRMED) throw new Error('Take a backup first (npm run migrate -- backup, or mongodump) and set MIGRATION_BACKUP_CONFIRMED=1');
    const report = await migrate({ clinicName: process.env.INITIAL_CLINIC_NAME ?? 'Main Clinic', clinicSlug: process.env.INITIAL_CLINIC_SLUG ?? 'main-clinic', timezone: process.env.INITIAL_CLINIC_TIMEZONE ?? 'Africa/Cairo', platformAdminEmail: process.env.PLATFORM_ADMIN_EMAIL ?? env.ADMIN_EMAIL });
    await ensureIndexes();
    console.info(JSON.stringify(report, null, 2));
  } else if (command === 'validate') {
    const r = await validate(); console.info(JSON.stringify(r, null, 2)); process.exitCode = r.ok ? 0 : 1;
  } else if (command === 'rollback') {
    console.info(JSON.stringify(await rollback()));
  } else throw new Error('Usage: npm run migrate -- <backup|migrate|validate|rollback>');
  process.exit(process.exitCode ?? 0);
}
main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
