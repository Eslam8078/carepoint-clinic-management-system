import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

let replSet: MongoMemoryReplSet | undefined;

/** Starts an isolated single-node MongoDB replica set (transactions work) and connects mongoose to it. Never touches real data. */
export async function startTestDb() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.MONGODB_URI = replSet.getUri('carepoint_test');
  mongoose.set('strictQuery', true);
  await mongoose.connect(process.env.MONGODB_URI);
  const { ensureIndexes } = await import('../config/indexes.js');
  await ensureIndexes();
}

export async function stopTestDb() {
  await mongoose.disconnect();
  await replSet?.stop();
}

export async function resetDb() {
  const collections = await mongoose.connection.db!.collections();
  for (const c of collections) await c.deleteMany({});
}

export async function loadApp() {
  const { app } = await import('../app.js');
  return app;
}

/** Creates a live session (as login would) and returns a signed access token bound to it. */
export async function tokenFor(user: { _id: unknown; tokenVersion?: number }) {
  const { RefreshSession } = await import('../modules/auth/session.model.js');
  const familyId = `fam-${Math.random().toString(36).slice(2)}`;
  await RefreshSession.create({ userId: user._id, familyId, tokenHash: `test-${familyId}`, expiresAt: new Date(Date.now() + 3600_000) });
  return jwt.sign({ sub: String(user._id), sid: familyId, ver: user.tokenVersion ?? 0 }, process.env.JWT_SECRET!, { expiresIn: '1h' });
}

export const TEST_PASSWORD = 'Correct-Horse-Battery-9';

export interface ClinicFixture {
  clinic: any; admin: any; doctorUser: any; doctor: any; patient: any; specialty: any;
  adminToken: string; doctorToken: string; patientToken: string;
}

/** Builds one fully independent clinic: admin, doctor (+profile, specialty), patient, all with memberships. */
export async function createClinicFixture(tag: string, timezone = 'Africa/Cairo'): Promise<ClinicFixture> {
  const { User } = await import('../modules/users/user.model.js');
  const { Doctor } = await import('../modules/doctors/doctor.model.js');
  const { Specialty } = await import('../modules/specialties/specialty.model.js');
  const { Clinic, ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);
  const clinic = await Clinic.create({ name: `Clinic ${tag}`, slug: `clinic-${tag.toLowerCase()}`, timezone });
  const admin = await User.create({ fullName: `Admin ${tag}`, email: `admin.${tag}@test.local`, passwordHash, role: 'admin' });
  const doctorUser = await User.create({ fullName: `Doctor ${tag}`, email: `doctor.${tag}@test.local`, passwordHash, role: 'doctor' });
  const patient = await User.create({ fullName: `Patient ${tag}`, email: `patient.${tag}@test.local`, passwordHash, role: 'patient' });
  await ClinicMembership.create([
    { userId: admin._id, clinicId: clinic._id, role: 'clinic_admin' },
    { userId: doctorUser._id, clinicId: clinic._id, role: 'doctor' },
    { userId: patient._id, clinicId: clinic._id, role: 'patient' },
  ]);
  const specialty = await Specialty.create({ clinicId: clinic._id, name: `General ${tag}` });
  const doctor = await Doctor.create({ userId: doctorUser._id, specialtyIds: [specialty._id], consultationFee: 300 });
  return { clinic, admin, doctorUser, doctor, patient, specialty, adminToken: await tokenFor(admin), doctorToken: await tokenFor(doctorUser), patientToken: await tokenFor(patient) };
}

export const as = (token: string, clinicId?: unknown) => {
  const h: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (clinicId) h['X-Clinic-Id'] = String(clinicId);
  return h;
};

import { createHmac } from 'node:crypto';
const hmacFields = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
/** Signs a Paymob transaction object the way Paymob does (concatenated fields, HMAC-SHA512) for webhook tests. */
export function signPaymob(tx: Record<string, any>, secret = process.env.PAYMOB_HMAC_SECRET!) {
  const read = (path: string) => path.split('.').reduce<any>((v, k) => (v && typeof v === 'object' ? v[k] : undefined), tx);
  const msg = hmacFields.map((f) => { const v = read(f); return typeof v === 'boolean' ? String(v) : v == null ? '' : String(v); }).join('');
  return createHmac('sha512', secret).update(msg).digest('hex');
}
