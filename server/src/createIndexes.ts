import mongoose from 'mongoose';
import { connectDatabase } from './config/database.js';
import { ensureIndexes } from './config/indexes.js';

async function main() {
  await connectDatabase();
  await ensureIndexes();
  await mongoose.disconnect();
}
main().catch(async error => { console.error(error); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
