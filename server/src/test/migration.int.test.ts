import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, resetDb } from './harness.js';

beforeAll(async () => { await startTestDb(); });
afterAll(async () => { await stopTestDb(); });
const col = (n: string) => mongoose.connection.db!.collection(n);
const oid = () => new mongoose.Types.ObjectId();

describe('migration 001: single clinic -> multi-tenant', () => {
  const ids = { admin: oid(), docUser: oid(), patient: oid(), doctor: oid(), appt: oid(), slot: oid(), rec: oid(), orphanAppt: oid() };
  const opts = { clinicName: 'Legacy Clinic', clinicSlug: 'legacy', timezone: 'Africa/Cairo', platformAdminEmail: 'admin@legacy.test' };

  beforeAll(async () => {
    await resetDb();
    const now = new Date();
    await col('users').insertMany([
      { _id: ids.admin, fullName: 'Legacy Admin', email: 'admin@legacy.test', passwordHash: 'x', role: 'admin', isActive: true },
      { _id: ids.docUser, fullName: 'Legacy Doc', email: 'doc@legacy.test', passwordHash: 'x', role: 'doctor', isActive: true },
      { _id: ids.patient, fullName: 'Legacy Pat', email: 'pat@legacy.test', passwordHash: 'x', role: 'patient', isActive: true },
    ]);
    await col('doctors').insertOne({ _id: ids.doctor, userId: ids.docUser, specialtyIds: [] });
    await col('specialties').insertOne({ _id: oid(), name: 'Legacy Spec' });
    await col('timeslots').insertOne({ _id: ids.slot, doctorId: ids.doctor, startAt: now, endAt: now, status: 'booked' });
    await col('appointments').insertMany([
      { _id: ids.appt, patientId: ids.patient, doctorId: ids.doctor, timeSlotId: ids.slot, startAt: now, endAt: now, status: 'completed' },
      { _id: ids.orphanAppt, patientId: oid() /* nonexistent user: ownership unprovable */, doctorId: ids.doctor, timeSlotId: oid(), startAt: now, endAt: now, status: 'completed' },
    ]);
    await col('medicalrecords').insertOne({ _id: ids.rec, patientId: ids.patient, doctorId: ids.doctor, appointmentId: ids.appt, diagnosis: 'legacy' });
    await col('invoices').insertOne({ _id: oid(), patientId: ids.patient, appointmentId: ids.appt, invoiceNumber: 'CP-LEGACY-1', total: 100, subtotal: 100 });
    await col('notifications').insertOne({ _id: oid(), userId: ids.patient, title: 't', message: 'm' });
    await col('invoices').createIndex({ invoiceNumber: 1 }, { unique: true }); // legacy global-unique index
  });

  it('backup exports all collections', async () => {
    const { backup } = await import('../migrations/001-single-to-multi-tenant.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-backup-'));
    const files = await backup(dir);
    expect(files.length).toBeGreaterThan(5);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'users.json'), 'utf8'))).toHaveLength(3);
  });

  it('migrates provable data, keeps ids, quarantines the unprovable record, and is idempotent', async () => {
    const { migrate, validate } = await import('../migrations/001-single-to-multi-tenant.js');
    const r1 = await migrate(opts);
    expect(r1.created).toBe(true);
    expect(r1.memberships).toBe(3);
    expect(r1.assigned.appointments).toBe(1);
    expect(r1.quarantined.appointments).toBe(1);
    const clinicId = new mongoose.Types.ObjectId(r1.clinicId);
    expect(await col('appointments').findOne({ _id: ids.appt })).toMatchObject({ clinicId });
    expect(await col('appointments').findOne({ _id: ids.orphanAppt })).not.toHaveProperty('clinicId');
    expect(await col('medicalrecords').findOne({ _id: ids.rec })).toMatchObject({ clinicId });
    expect(await col('users').findOne({ _id: ids.admin })).toMatchObject({ isPlatformAdmin: true });
    expect(await col('clinicmemberships').countDocuments({ clinicId, role: 'clinic_admin' })).toBe(1);
    expect(await col('_migration_quarantine').countDocuments({})).toBe(1);
    const v = await validate();
    expect(v.ok).toBe(true);
    // second run changes nothing
    const r2 = await migrate(opts);
    expect(r2.created).toBe(false);
    expect(r2.memberships).toBe(0);
    expect(Object.values(r2.assigned).every((n) => n === 0)).toBe(true);
    expect(await col('clinicmemberships').countDocuments({})).toBe(3);
    expect(await col('_migration_quarantine').countDocuments({})).toBe(1);
  });

  it('legacy invoice-number uniqueness is now per clinic', async () => {
    const { ensureIndexes } = await import('../config/indexes.js');
    await ensureIndexes();
    const idx = await col('invoices').indexes();
    expect(idx.find((i) => i.name === 'invoiceNumber_1')).toBeUndefined();
    expect(idx.find((i) => i.name === 'clinicId_1_invoiceNumber_1')?.unique).toBe(true);
  });

  it('rollback removes tenancy fields and records but keeps business data', async () => {
    const { rollback } = await import('../migrations/001-single-to-multi-tenant.js');
    expect((await rollback()).reverted).toBe(true);
    expect(await col('appointments').countDocuments({})).toBe(2);
    expect(await col('appointments').countDocuments({ clinicId: { $exists: true } })).toBe(0);
    expect(await col('clinicmemberships').countDocuments({})).toBe(0);
    expect(await col('clinics').countDocuments({})).toBe(0);
    expect(await col('users').countDocuments({})).toBe(3);
  });
});
