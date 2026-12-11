import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, tokenFor, TEST_PASSWORD, type ClinicFixture } from './harness.js';
import { seedClinical } from './seed-clinical.js';

let app: any; let A: ClinicFixture; let B: ClinicFixture; let seeded: any;
let otherDoctorToken: string; let otherDoctor: any;

beforeAll(async () => {
  await startTestDb();
  app = await loadApp();
  await resetDb();
  A = await createClinicFixture('CD');
  B = await createClinicFixture('CE');
  seeded = await seedClinical(A, 'cd');

  const { User } = await import('../modules/users/user.model.js');
  const { Doctor } = await import('../modules/doctors/doctor.model.js');
  const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
  const user = await User.create({ fullName: 'Colleague Doctor', email: 'colleague.doctor@test.local', passwordHash: await bcrypt.hash(TEST_PASSWORD, 4), role: 'doctor' });
  await ClinicMembership.create({ userId: user._id, clinicId: A.clinic._id, role: 'doctor' });
  otherDoctor = await Doctor.create({ userId: user._id, specialtyIds: [A.specialty._id], consultationFee: 200 });
  otherDoctorToken = await tokenFor(user);
});
afterAll(async () => { await stopTestDb(); });

const del = (token: string, clinicId: unknown, path: string) =>
  request(app).delete(`/api/v1/clinical${path}`).set(as(token, clinicId));

describe('deleting clinical records', () => {
  it('refuses to delete a medical record that still has a prescription, a lab order and an invoice', async () => {
    const res = await del(A.adminToken, A.clinic._id, `/records/${seeded.record._id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('1 prescription(s)');
    expect(res.body.error.message).toContain('1 lab order(s)');
    expect(res.body.error.message).toContain('1 invoice(s)');

    const { MedicalRecord } = await import('../modules/clinical/clinical.models.js');
    expect(await MedicalRecord.countDocuments({ _id: seeded.record._id })).toBe(1);
  });

  it('refuses to delete a lab order once it is being processed', async () => {
    const { LabOrder } = await import('../modules/clinical/clinical.models.js');
    await LabOrder.updateOne({ _id: seeded.lab._id }, { $set: { status: 'processing' } });
    const refused = await del(A.doctorToken, A.clinic._id, `/lab-orders/${seeded.lab._id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('already in progress');
    await LabOrder.updateOne({ _id: seeded.lab._id }, { $set: { status: 'requested' } });
    expect((await del(A.doctorToken, A.clinic._id, `/lab-orders/${seeded.lab._id}`)).status).toBe(200);
  });

  it('refuses to delete an invoice that already has money against it', async () => {
    const { Invoice } = await import('../modules/clinical/clinical.models.js');
    await Invoice.updateOne({ _id: seeded.invoice._id }, { $set: { paidAmount: 100 } });
    const refused = await del(A.adminToken, A.clinic._id, `/invoices/${seeded.invoice._id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('Void it instead');
    await Invoice.updateOne({ _id: seeded.invoice._id }, { $set: { paidAmount: 0 } });
    expect((await del(A.adminToken, A.clinic._id, `/invoices/${seeded.invoice._id}`)).status).toBe(200);
  });

  it('keeps a doctor to their own records, and the clinic to its own rows', async () => {
    expect((await del(otherDoctorToken, A.clinic._id, `/records/${seeded.record._id}`)).status).toBe(403);
    expect((await del(otherDoctorToken, A.clinic._id, `/prescriptions/${seeded.prescription._id}`)).status).toBe(403);
    expect((await del(A.patientToken, A.clinic._id, `/records/${seeded.record._id}`)).status).toBe(403);
    // Same ids through another clinic resolve to nothing at all.
    expect((await del(B.adminToken, B.clinic._id, `/records/${seeded.record._id}`)).status).toBe(404);
    expect((await del(B.adminToken, B.clinic._id, `/prescriptions/${seeded.prescription._id}`)).status).toBe(404);
    // Only an administrator may delete an invoice.
    expect((await del(A.doctorToken, A.clinic._id, `/invoices/${seeded.invoice._id}`)).status).toBe(403);
    expect((await del(A.adminToken, A.clinic._id, '/records/not-an-id')).status).toBe(400);
    expect((await del(A.adminToken, A.clinic._id, '/records/64b7f9f2f1f2f2f2f2f2f2f2')).status).toBe(404);
  });

  it('deletes the record once nothing depends on it, and writes an audit entry for each delete', async () => {
    expect((await del(A.doctorToken, A.clinic._id, `/prescriptions/${seeded.prescription._id}`)).status).toBe(200);
    const record = await del(A.doctorToken, A.clinic._id, `/records/${seeded.record._id}`);
    expect(record.status).toBe(200);
    expect(record.body.data).toEqual({ deleted: true });

    const { MedicalRecord, Prescription, LabOrder, Invoice, AuditLog } = await import('../modules/clinical/clinical.models.js');
    expect(await MedicalRecord.countDocuments({ _id: seeded.record._id })).toBe(0);
    expect(await Prescription.countDocuments({ _id: seeded.prescription._id })).toBe(0);
    expect(await LabOrder.countDocuments({ _id: seeded.lab._id })).toBe(0);
    expect(await Invoice.countDocuments({ _id: seeded.invoice._id })).toBe(0);

    const audited = await AuditLog.find({ clinicId: A.clinic._id, action: 'delete' }).lean();
    expect(audited.map((row: any) => row.resource).sort()).toEqual(['invoice', 'lab_order', 'medical_record', 'prescription']);
    expect(audited.every((row: any) => row.actorId)).toBe(true);

    // A second delete of the same record is a clean 404, not a crash.
    expect((await del(A.doctorToken, A.clinic._id, `/records/${seeded.record._id}`)).status).toBe(404);
  });
});
