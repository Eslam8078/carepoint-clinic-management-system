import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, tokenFor, type ClinicFixture } from './harness.js';
import { seedClinical } from './seed-clinical.js';

let app: any; let A: ClinicFixture; let B: ClinicFixture; let dA: any; let dB: any;

beforeAll(async () => {
  await startTestDb();
  app = await loadApp();
  await resetDb();
  A = await createClinicFixture('A');
  B = await createClinicFixture('B');
  dA = await seedClinical(A, 'A');
  dB = await seedClinical(B, 'B');
});
afterAll(async () => { await stopTestDb(); });

const ids = (res: any) => (res.body.data ?? []).map((x: any) => String(x._id));

describe('tenant context resolution', () => {
  it('rejects a clinic the user is not a member of (header)', async () => {
    const res = await request(app).get('/api/v1/clinical/records').set(as(A.adminToken, B.clinic._id));
    expect(res.status).toBe(403);
  });
  it('rejects a malformed clinic id', async () => {
    const res = await request(app).get('/api/v1/clinical/records').set(as(A.adminToken, 'not-an-id'));
    expect(res.status).toBe(400);
  });
  it('ignores clinic ids supplied in query string or body', async () => {
    const res = await request(app).get(`/api/v1/clinical/records?clinicId=${B.clinic._id}`).set(as(A.adminToken, A.clinic._id));
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([String(dA.record._id)]);
    // asking for another clinic's patient id returns nothing: the clinic filter always applies
    const other = await request(app).get(`/api/v1/clinical/records?patientId=${B.patient._id}`).set(as(A.adminToken, A.clinic._id));
    expect(ids(other)).toEqual([]);
  });
  it('rejects unauthenticated requests', async () => {
    expect((await request(app).get('/api/v1/clinical/records')).status).toBe(401);
  });
  it('a suspended membership loses access immediately', async () => {
    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    await ClinicMembership.updateOne({ userId: A.patient._id, clinicId: A.clinic._id }, { status: 'suspended' });
    expect((await request(app).get('/api/v1/clinical/records').set(as(A.patientToken, A.clinic._id))).status).toBe(403);
    await ClinicMembership.updateOne({ userId: A.patient._id, clinicId: A.clinic._id }, { status: 'active' });
  });
  it('a suspended clinic denies all members', async () => {
    const { Clinic } = await import('../modules/tenancy/tenancy.models.js');
    await Clinic.updateOne({ _id: A.clinic._id }, { status: 'suspended' });
    expect((await request(app).get('/api/v1/clinical/records').set(as(A.adminToken, A.clinic._id))).status).toBe(403);
    await Clinic.updateOne({ _id: A.clinic._id }, { status: 'active' });
  });
});

describe('Clinic A cannot read Clinic B data (lists and direct ids)', () => {
  it('lists only own-clinic records, prescriptions, lab orders, invoices, reviews for every role', async () => {
    for (const [token, role] of [[A.adminToken, 'admin'], [A.doctorToken, 'doctor'], [A.patientToken, 'patient']] as const) {
      const h = as(token, A.clinic._id);
      const records = await request(app).get('/api/v1/clinical/records').set(h);
      expect(ids(records), `records ${role}`).toEqual([String(dA.record._id)]);
      const rx = await request(app).get('/api/v1/clinical/prescriptions').set(h);
      expect(ids(rx), `rx ${role}`).toEqual([String(dA.prescription._id)]);
      const lab = await request(app).get('/api/v1/clinical/lab-orders').set(h);
      expect(ids(lab), `lab ${role}`).toEqual([String(dA.lab._id)]);
      const reviews = await request(app).get('/api/v1/clinical/reviews').set(h);
      for (const id of ids(reviews)) expect(id).not.toBe(String(dB.review._id));
    }
    const inv = await request(app).get('/api/v1/clinical/invoices').set(as(A.adminToken, A.clinic._id));
    expect(ids(inv)).toEqual([String(dA.invoice._id)]);
    const invP = await request(app).get('/api/v1/clinical/invoices').set(as(A.patientToken, A.clinic._id));
    expect(ids(invP)).toEqual([String(dA.invoice._id)]);
  });
  it('direct record id from Clinic B is 404 for Clinic A users', async () => {
    for (const t of [A.adminToken, A.doctorToken, A.patientToken]) {
      const res = await request(app).get(`/api/v1/clinical/records/${dB.record._id}`).set(as(t, A.clinic._id));
      expect(res.status).toBe(404);
    }
  });
  it('Clinic A admin cannot see Clinic B appointments, patients, doctors, specialties, audit logs, reports', async () => {
    const h = as(A.adminToken, A.clinic._id);
    const appts = await request(app).get('/api/v1/appointments/admin/all').set(h);
    expect(ids(appts)).toEqual([String(dA.appointment._id)]);
    const patients = await request(app).get('/api/v1/admin/manage/patients').set(h);
    expect(ids(patients)).toEqual([String(A.patient._id)]);
    const doctors = await request(app).get('/api/v1/admin/manage/doctors').set(h);
    expect(ids(doctors)).toEqual([String(A.doctor._id)]);
    const spec = await request(app).get('/api/v1/admin/manage/specialties').set(h);
    expect(ids(spec)).toEqual([String(A.specialty._id)]);
    const audit = await request(app).get('/api/v1/clinical/audit-logs').set(h);
    for (const log of audit.body.data) expect(String(log.clinicId)).toBe(String(A.clinic._id));
    const report = await request(app).get('/api/v1/admin/reports/summary').set(h);
    expect(report.body.data.patients).toBe(1);
    expect(report.body.data.doctors).toBe(1);
    expect(report.body.data.completedAppointments).toBe(1);
    expect(report.body.data.invoicedTotal).toBe(300);
  });
  it('Clinic A patient sees only own notifications and payments', async () => {
    const h = as(A.patientToken, A.clinic._id);
    const n = await request(app).get('/api/v1/notifications').set(h);
    expect(n.body.data.notifications.map((x: any) => String(x._id))).toEqual([String(dA.notification._id)]);
    const p = await request(app).get('/api/v1/payments/mine').set(h);
    expect(ids(p)).toEqual([String(dA.payment._id)]);
  });
  it('doctor directory, availability and schedules are clinic-scoped', async () => {
    const h = as(A.patientToken, A.clinic._id);
    const list = await request(app).get('/api/v1/doctors').set(h);
    expect(ids(list)).toEqual([String(A.doctor._id)]);
    const avail = await request(app).get(`/api/v1/doctors/${B.doctor._id}/availability?date=2030-01-01`).set(h);
    expect(avail.status).toBe(404);
    const sched = await request(app).get(`/api/v1/schedules/doctors/${B.doctor._id}`).set(as(A.adminToken, A.clinic._id));
    expect(sched.status).toBe(404);
  });
});

describe('Clinic A cannot modify Clinic B data', () => {
  it('cannot change a Clinic B lab order result', async () => {
    const res = await request(app).patch(`/api/v1/clinical/lab-orders/${dB.lab._id}/result`).set(as(A.adminToken, A.clinic._id)).send({ status: 'sample_collected' });
    expect(res.status).toBe(404);
    const { LabOrder } = await import('../modules/clinical/clinical.models.js');
    expect((await LabOrder.findById(dB.lab._id))!.status).toBe('requested');
  });
  it('cannot record a payment against a Clinic B invoice', async () => {
    const res = await request(app).post(`/api/v1/clinical/invoices/${dB.invoice._id}/payments`).set(as(A.adminToken, A.clinic._id)).send({ amount: 10, method: 'cash' });
    expect(res.status).toBe(409);
    const { Invoice } = await import('../modules/clinical/clinical.models.js');
    expect((await Invoice.findById(dB.invoice._id))!.paidAmount).toBe(0);
  });
  it('cannot moderate a Clinic B review', async () => {
    const res = await request(app).patch(`/api/v1/clinical/reviews/${dB.review._id}/moderation`).set(as(A.adminToken, A.clinic._id)).send({ status: 'approved' });
    expect(res.status).toBe(404);
  });
  it('cannot change status of a Clinic B appointment', async () => {
    const res = await request(app).patch(`/api/v1/admin/manage/appointments/${dB.appointment._id}/status`).set(as(A.adminToken, A.clinic._id)).send({ status: 'cancelled' });
    expect(res.status).toBe(404);
  });
  it('cannot edit a Clinic B doctor, specialty, schedule or membership', async () => {
    const h = as(A.adminToken, A.clinic._id);
    expect((await request(app).patch(`/api/v1/admin/manage/doctors/${B.doctor._id}`).set(h).send({ bio: 'x' })).status).toBe(404);
    expect((await request(app).patch(`/api/v1/admin/manage/doctors/${B.doctor._id}/status`).set(h).send({ isActive: false })).status).toBe(404);
    expect((await request(app).patch(`/api/v1/admin/manage/specialties/${B.specialty._id}`).set(h).send({ name: 'Hacked' })).status).toBe(404);
    expect((await request(app).patch(`/api/v1/admin/manage/patients/${B.patient._id}/status`).set(h).send({ isActive: false })).status).toBe(404);
    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    const bm = await ClinicMembership.findOne({ userId: B.patient._id, clinicId: B.clinic._id });
    expect((await request(app).patch(`/api/v1/admin/manage/members/${bm!._id}/status`).set(h).send({ status: 'suspended' })).status).toBe(404);
    expect((await ClinicMembership.findById(bm!._id))!.status).toBe('active');
  });
  it('cannot create an invoice or record for a Clinic B appointment', async () => {
    const inv = await request(app).post('/api/v1/clinical/invoices').set(as(A.adminToken, A.clinic._id)).send({ appointmentId: String(dB.appointment._id), items: [{ description: 'x', quantity: 1, unitPrice: 5 }] });
    expect(inv.status).toBe(404);
    const rec = await request(app).post('/api/v1/clinical/records').set(as(A.doctorToken, A.clinic._id)).send({ appointmentId: String(dB.appointment._id), diagnosis: 'xx' });
    expect(rec.status).toBe(403);
  });
  it('cannot book, cancel or reschedule using Clinic B slots/appointments', async () => {
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const free = await TimeSlot.create({ clinicId: B.clinic._id, doctorId: B.doctor._id, startAt: new Date(Date.now() + 86400000), endAt: new Date(Date.now() + 86400000 + 1800000), status: 'available' });
    const book = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(free._id) });
    expect(book.status).toBe(404);
    expect((await TimeSlot.findById(free._id))!.status).toBe('available');
    const cancel = await request(app).patch(`/api/v1/appointments/${dB.appointment._id}/cancel`).set(as(A.patientToken, A.clinic._id)).send({});
    expect(cancel.status).toBe(404);
  });
  it('cannot start payment for a Clinic B invoice', async () => {
    const res = await request(app).post(`/api/v1/payments/invoices/${dB.invoice._id}/checkout`).set(as(A.patientToken, A.clinic._id));
    expect([404, 503]).toContain(res.status);
  });
  it('cannot read or mark Clinic B notifications', async () => {
    const res = await request(app).patch(`/api/v1/notifications/${dB.notification._id}/read`).set(as(A.patientToken, A.clinic._id));
    expect(res.status).toBe(404);
  });
});

describe('within a clinic, roles are separated', () => {
  it('patients cannot use admin endpoints or change role/membership', async () => {
    const h = as(A.patientToken, A.clinic._id);
    expect((await request(app).get('/api/v1/admin/manage/patients').set(h)).status).toBe(403);
    expect((await request(app).patch('/api/v1/auth/me').set(h).send({ role: 'admin' })).status).toBe(400);
    expect((await request(app).patch('/api/v1/auth/me').set(h).send({ isPlatformAdmin: true })).status).toBe(400);
    expect((await request(app).post('/api/v1/platform/clinics').set(h).send({})).status).toBe(403);
  });
  it('a doctor cannot read another doctor\'s records in the same clinic', async () => {
    const { User } = await import('../modules/users/user.model.js');
    const { Doctor } = await import('../modules/doctors/doctor.model.js');
    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    const u = await User.create({ fullName: 'Other Doc', email: 'other.doc@test.local', passwordHash: 'x', role: 'doctor' });
    await Doctor.create({ userId: u._id, specialtyIds: [A.specialty._id] });
    await ClinicMembership.create({ userId: u._id, clinicId: A.clinic._id, role: 'doctor' });
    const t = await tokenFor(u);
    const list = await request(app).get('/api/v1/clinical/records').set(as(t, A.clinic._id));
    expect(ids(list)).toEqual([]);
    expect((await request(app).get(`/api/v1/clinical/records/${dA.record._id}`).set(as(t, A.clinic._id))).status).toBe(404);
  });
  it('platform admin has no implicit clinical access', async () => {
    const { User } = await import('../modules/users/user.model.js');
    const p = await User.create({ fullName: 'Platform', email: 'platform@test.local', passwordHash: 'x', role: 'admin', isPlatformAdmin: true });
    const t = await tokenFor(p);
    expect((await request(app).get('/api/v1/clinical/records').set(as(t, A.clinic._id))).status).toBe(403);
    expect((await request(app).get('/api/v1/clinical/records').set(as(t))).status).toBe(403);
    const clinics = await request(app).get('/api/v1/platform/clinics').set(as(t));
    expect(clinics.status).toBe(200);
  });
});

describe('doctor working in two clinics', () => {
  it('sees only the selected clinic\'s data and must choose a clinic', async () => {
    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    await ClinicMembership.create({ userId: A.doctorUser._id, clinicId: B.clinic._id, role: 'doctor' });
    // two memberships and no header: ambiguous, must select
    expect((await request(app).get('/api/v1/clinical/records').set(as(A.doctorToken))).status).toBe(400);
    const inA = await request(app).get('/api/v1/appointments/doctor/my').set(as(A.doctorToken, A.clinic._id));
    expect(ids(inA)).toEqual([String(dA.appointment._id)]);
    const inB = await request(app).get('/api/v1/appointments/doctor/my').set(as(A.doctorToken, B.clinic._id));
    expect(inB.status).toBe(200);
    expect(ids(inB)).toEqual([]); // B's appointments belong to B's own doctor profile, not this doctor
    const recA = await request(app).get('/api/v1/clinical/records').set(as(A.doctorToken, A.clinic._id));
    expect(ids(recA)).toEqual([String(dA.record._id)]);
    const recB = await request(app).get('/api/v1/clinical/records').set(as(A.doctorToken, B.clinic._id));
    expect(ids(recB)).toEqual([]);
    expect((await request(app).get(`/api/v1/clinical/records/${dB.record._id}`).set(as(A.doctorToken, B.clinic._id))).status).toBe(404);
    await ClinicMembership.deleteOne({ userId: A.doctorUser._id, clinicId: B.clinic._id });
  });
});
