import { connectDatabase } from './config/database.js';
import { ensureIndexes } from './config/indexes.js';
import { ensurePlatformAdmin } from './bootstrap.js';

/** Creates (or confirms) the PLATFORM administrator. Clinic administrators are created per clinic by the platform admin. */
async function main() {
  await connectDatabase();
  await ensureIndexes();
  console.info(`Platform administrator: ${await ensurePlatformAdmin()}`);
  process.exit(0);
}
main().catch((error) => { console.error(error); process.exit(1); });
