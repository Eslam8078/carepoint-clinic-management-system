/**
 * Migration 001: single-clinic data -> multi-clinic tenancy.
 *
 * Safe by design:
 *  - backup() exports every collection to JSON before anything is changed (run it first; mongodump is still recommended).
 *  - migrate() is idempotent: it only touches documents that have no clinicId yet, never deletes data, and keeps all _ids.
 *  - Ownership is assigned to the initial clinic only when it can be PROVEN from references (patient/doctor/appointment chain).
 *    Anything that cannot be proven is copied to `_migration_quarantine` and left WITHOUT clinicId for manual resolution.
 *  - validate() reports unmigrated and quarantined documents.
 *  - rollback() removes clinicId from migrated documents and the memberships/clinic created by this migration.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';

const MIGRATION_ID = '001-single-to-multi-tenant';
type Id = mongoose.Types.ObjectId;

export interface MigrateOptions { clinicName: string; clinicSlug: string; timezone: string; platformAdminEmail?: string }
export interface MigrationReport { clinicId: string; created: boolean; assigned: Record<string, number>; memberships: number; quarantined: Record<string, number> }

const db = () => mongoose.connection.db!;
const col = (name: string) => db().collection(name);

const TENANT_COLLECTIONS = ['specialties', 'doctorschedules', 'timeslots', 'appointments', 'medicalrecords', 'prescriptions', 'invoices', 'laborders', 'doctorreviews', 'notifications', 'paymentattempts', 'auditlogs'] as const;

export async function backup(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  for (const c of await db().collections()) {
    const docs = await c.find({}).toArray();
    const file = path.join(dir, `${c.collectionName}.json`);
    fs.writeFileSync(file, JSON.stringify(docs));
    files.push(file);
  }
  return files;
}

async function quarantine(collection: string, doc: Record<string, unknown>, reason: string) {
  await col('_migration_quarantine').updateOne({ migration: MIGRATION_ID, collection, docId: doc._id }, { $setOnInsert: { migration: MIGRATION_ID, collection, docId: doc._id, reason, doc, at: new Date() } }, { upsert: true });
}

export async function migrate(opts: MigrateOptions): Promise<MigrationReport> {
  const state = col('_migrations');
  // 1. clinic
  let clinic = await col('clinics').findOne({ slug: opts.clinicSlug });
  let created = false;
  if (!clinic) {
    const now = new Date();
    const inserted = await col('clinics').insertOne({ name: opts.clinicName, slug: opts.clinicSlug, timezone: opts.timezone, status: 'active', settings: { cancellationWindowHours: 0, currency: 'EGP' }, createdAt: now, updatedAt: now });
    clinic = await col('clinics').findOne({ _id: inserted.insertedId });
    created = true;
    await state.updateOne({ _id: MIGRATION_ID as any }, { $set: { clinicId: clinic!._id, startedAt: now } }, { upsert: true });
  }
  const clinicId = clinic!._id as Id;

  // 2. replace legacy global-unique indexes with tenant-scoped ones
  for (const [coll, name] of [['invoices', 'invoiceNumber_1'], ['specialties', 'name_1']] as const) {
    try { await col(coll).dropIndex(name); } catch { /* already dropped or never existed */ }
  }

  // 3. memberships for every user (a single-clinic deployment: every account belongs to that clinic)
  const roleMap: Record<string, string> = { admin: 'clinic_admin', doctor: 'doctor', patient: 'patient' };
  let memberships = 0;
  for await (const user of col('users').find({})) {
    const role = roleMap[user.role as string];
    if (!role) { await quarantine('users', user, 'unknown role'); continue; }
    const res = await col('clinicmemberships').updateOne({ userId: user._id, clinicId }, { $setOnInsert: { userId: user._id, clinicId, role, status: 'active', branchIds: [], createdAt: new Date(), updatedAt: new Date() } }, { upsert: true });
    if (res.upsertedCount) memberships++;
  }
  if (opts.platformAdminEmail) await col('users').updateOne({ email: opts.platformAdminEmail.toLowerCase(), role: 'admin' }, { $set: { isPlatformAdmin: true } });

  // 4. provable ownership
  const userRole = new Map<string, string>();
  for await (const u of col('users').find({}, { projection: { role: 1 } })) userRole.set(String(u._id), u.role as string);
  const doctorIds = new Set<string>();
  for await (const d of col('doctors').find({}, { projection: { userId: 1 } })) if (userRole.get(String(d.userId)) === 'doctor') doctorIds.add(String(d._id));
  const apptOk = new Set<string>();
  const assigned: Record<string, number> = {}; const quarantined: Record<string, number> = {};

  const provable: Record<string, (doc: any) => boolean> = {
    specialties: () => true,
    doctorschedules: (d) => doctorIds.has(String(d.doctorId)),
    timeslots: (d) => doctorIds.has(String(d.doctorId)),
    appointments: (d) => userRole.get(String(d.patientId)) === 'patient' && doctorIds.has(String(d.doctorId)),
    medicalrecords: (d) => userRole.get(String(d.patientId)) === 'patient' && doctorIds.has(String(d.doctorId)),
    prescriptions: (d) => userRole.get(String(d.patientId)) === 'patient' && doctorIds.has(String(d.doctorId)),
    invoices: (d) => userRole.get(String(d.patientId)) === 'patient',
    laborders: (d) => userRole.get(String(d.patientId)) === 'patient' && doctorIds.has(String(d.doctorId)),
    doctorreviews: (d) => userRole.get(String(d.patientId)) === 'patient' && doctorIds.has(String(d.doctorId)),
    notifications: (d) => userRole.has(String(d.userId)),
    paymentattempts: (d) => userRole.get(String(d.patientId)) === 'patient',
    auditlogs: (d) => userRole.has(String(d.actorId)),
  };
  for (const name of TENANT_COLLECTIONS) {
    assigned[name] = 0; quarantined[name] = 0;
    for await (const doc of col(name).find({ clinicId: { $exists: false } })) {
      let ok = provable[name](doc);
      // children must agree with their appointment / medical record parent
      if (ok && name === 'medicalrecords') ok = await col('appointments').countDocuments({ _id: doc.appointmentId, patientId: doc.patientId, doctorId: doc.doctorId }) === 1;
      if (ok && name === 'invoices') ok = await col('appointments').countDocuments({ _id: doc.appointmentId, patientId: doc.patientId }) === 1;
      if (ok && (name === 'prescriptions' || name === 'laborders')) ok = await col('medicalrecords').countDocuments({ _id: doc.medicalRecordId, patientId: doc.patientId, doctorId: doc.doctorId }) === 1;
      if (ok && name === 'paymentattempts') ok = await col('invoices').countDocuments({ _id: doc.invoiceId, patientId: doc.patientId }) === 1;
      if (ok && name === 'doctorreviews') ok = await col('appointments').countDocuments({ _id: doc.appointmentId, patientId: doc.patientId, doctorId: doc.doctorId }) === 1;
      if (ok) { await col(name).updateOne({ _id: doc._id, clinicId: { $exists: false } }, { $set: { clinicId } }); assigned[name]++; }
      else if (name === 'auditlogs') { /* account-level audit rows legitimately have no clinic */ }
      else { await quarantine(name, doc, 'ownership could not be proven from references'); quarantined[name]++; }
    }
  }
  void apptOk;
  await state.updateOne({ _id: MIGRATION_ID as any }, { $set: { finishedAt: new Date() } }, { upsert: true });
  return { clinicId: String(clinicId), created, assigned, memberships, quarantined };
}

export async function validate() {
  const problems: string[] = [];
  const state = await col('_migrations').findOne({ _id: MIGRATION_ID as any });
  if (!state) return { ok: false, problems: ['migration has not run'], unmigrated: {} as Record<string, number> };
  const unmigrated: Record<string, number> = {};
  for (const name of TENANT_COLLECTIONS) {
    if (name === 'auditlogs') continue;
    const total = await col(name).countDocuments({ clinicId: { $exists: false } });
    const q = await col('_migration_quarantine').countDocuments({ migration: MIGRATION_ID, collection: name });
    unmigrated[name] = total;
    if (total > q) problems.push(`${name}: ${total - q} documents have no clinicId and are not quarantined`);
  }
  const usersWithoutMembership = await col('users').aggregate([{ $lookup: { from: 'clinicmemberships', localField: '_id', foreignField: 'userId', as: 'm' } }, { $match: { m: { $size: 0 } } }, { $count: 'n' }]).toArray();
  if (usersWithoutMembership[0]?.n) problems.push(`${usersWithoutMembership[0].n} users have no clinic membership`);
  return { ok: problems.length === 0, problems, unmigrated };
}

/** Reverts what migrate() did. Business data is kept; only tenancy fields/records created by the migration are removed. */
export async function rollback() {
  const state = await col('_migrations').findOne({ _id: MIGRATION_ID as any });
  if (!state?.clinicId) return { reverted: false };
  for (const name of TENANT_COLLECTIONS) await col(name).updateMany({ clinicId: state.clinicId }, { $unset: { clinicId: '' } });
  await col('clinicmemberships').deleteMany({ clinicId: state.clinicId });
  await col('clinics').deleteOne({ _id: state.clinicId });
  await col('_migrations').deleteOne({ _id: MIGRATION_ID as any });
  return { reverted: true };
}
