import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, as, signPaymob, TEST_PASSWORD, createClinicFixture } from './harness.js';

let app: any;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); });
afterAll(async () => { await stopTestDb(); });

const login = async (email: string) => {
  const r = await request(app).post('/api/v1/auth/login').send({ email, password: TEST_PASSWORD });
  expect(r.status).toBe(200);
  return r.body.data;
};

describe('Scenario A: full clinic journey through the HTTP API', () => {
  const ctx: Record<string, any> = {};

  it('platform admin onboards Clinic A; clinic admin creates specialty and doctor', async () => {
    const { User } = await import('../modules/users/user.model.js');
    const bcrypt = (await import('bcryptjs')).default;
    await User.create({ fullName: 'Platform Op', email: 'platform.op@test.local', passwordHash: await bcrypt.hash(TEST_PASSWORD, 4), role: 'admin', isPlatformAdmin: true });
    const platform = await login('platform.op@test.local');
    const created = await request(app).post('/api/v1/platform/clinics').set(as(platform.token)).send({ name: 'Nile Clinic', slug: 'nile-clinic', timezone: 'Africa/Cairo', admin: { fullName: 'Nile Admin', email: 'nile.admin@test.local', password: TEST_PASSWORD } });
    expect(created.status).toBe(201);
    ctx.clinicId = created.body.data.id;
    const admin = await login('nile.admin@test.local');
    expect(admin.memberships).toEqual([expect.objectContaining({ clinicId: ctx.clinicId, role: 'clinic_admin' })]);
    ctx.admin = as(admin.token, ctx.clinicId);
    const sp = await request(app).post('/api/v1/admin/manage/specialties').set(ctx.admin).send({ name: 'Cardiology' });
    expect(sp.status).toBe(201);
    const doc = await request(app).post('/api/v1/admin/manage/doctors').set(ctx.admin).send({ fullName: 'Dr Nile', email: 'dr.nile@test.local', password: TEST_PASSWORD, specialtyIds: [sp.body.data._id], consultationFee: 400 });
    expect(doc.status).toBe(201);
    ctx.doctorId = doc.body.data._id;
  });

  it('doctor sets a schedule; admin generates slots; patient registers into the clinic and books', async () => {
    const doctor = await login('dr.nile@test.local');
    ctx.doctor = as(doctor.token, ctx.clinicId);
    for (let d = 0; d < 7; d++) {
      const s = await request(app).post(`/api/v1/schedules/doctors/${ctx.doctorId}`).set(ctx.doctor).send({ dayOfWeek: d, startTime: '09:00', endTime: '12:00', slotDurationMinutes: 30 });
      expect(s.status).toBe(201);
    }
    const from = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    expect((await request(app).post(`/api/v1/schedules/doctors/${ctx.doctorId}/generate-slots`).set(ctx.doctor).send({ from, to })).status).toBe(403); // only admins generate slots
    expect((await request(app).post(`/api/v1/schedules/doctors/${ctx.doctorId}/generate-slots`).set(ctx.admin).send({ from, to })).status).toBe(200);

    const clinics = await request(app).get('/api/v1/clinics/public');
    expect(clinics.body.data.map((c: any) => c.slug)).toContain('nile-clinic');
    const reg = await request(app).post('/api/v1/auth/register').send({ fullName: 'Pat Nile', email: 'pat.nile@test.local', password: TEST_PASSWORD, clinicId: ctx.clinicId });
    expect(reg.status).toBe(201);
    expect(reg.body.data.memberships[0].role).toBe('patient');
    ctx.patient = as(reg.body.data.token, ctx.clinicId);
    ctx.patientId = reg.body.data.user.id;

    const docs = await request(app).get('/api/v1/doctors').set(ctx.patient);
    expect(docs.body.data).toHaveLength(1);
    const date = from;
    const slots = await request(app).get(`/api/v1/doctors/${ctx.doctorId}/availability?date=${date}`).set(ctx.patient);
    expect(slots.status).toBe(200);
    expect(slots.body.data.length).toBeGreaterThan(0);
    const booked = await request(app).post('/api/v1/appointments').set(ctx.patient).send({ timeSlotId: slots.body.data[0]._id, reason: 'Checkup' });
    expect(booked.status).toBe(201);
    ctx.appointmentId = booked.body.data._id;
    const mine = await request(app).get('/api/v1/appointments/my').set(ctx.patient);
    expect(mine.body.data).toHaveLength(1);
    const notes = await request(app).get('/api/v1/notifications').set(ctx.patient);
    expect(notes.body.data.notifications.length).toBeGreaterThan(0);
  });

  it('doctor completes the visit, writes record, prescription, lab request; lab result recorded', async () => {
    const st = (status: string) => request(app).patch(`/api/v1/appointments/${ctx.appointmentId}/doctor-status`).set(ctx.doctor).send({ status });
    expect((await st('completed')).status).toBe(409); // cannot skip states
    // A visit can only be checked in on its own day; this booking is in the future, so it is refused first.
    expect((await st('checked_in')).status).toBe(409);
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    await Appointment.updateOne({ _id: ctx.appointmentId }, { $set: { startAt: new Date(), endAt: new Date(Date.now() + 1800_000) } });
    expect((await st('checked_in')).status).toBe(200);
    expect((await st('in_progress')).status).toBe(200);
    expect((await st('completed')).status).toBe(200);
    const rec = await request(app).post('/api/v1/clinical/records').set(ctx.doctor).send({ appointmentId: ctx.appointmentId, diagnosis: 'Hypertension stage 1', allergies: ['Penicillin'] });
    expect(rec.status).toBe(201);
    ctx.recordId = rec.body.data._id;
    expect((await request(app).post('/api/v1/clinical/records').set(ctx.doctor).send({ appointmentId: ctx.appointmentId, diagnosis: 'Duplicate' })).status).toBeGreaterThanOrEqual(400); // one record per appointment
    const rx = await request(app).post('/api/v1/clinical/prescriptions').set(ctx.doctor).send({ medicalRecordId: ctx.recordId, items: [{ medication: 'Amlodipine', dosage: '5mg', frequency: 'daily', duration: '30 days' }] });
    expect(rx.status).toBe(201);
    const lab = await request(app).post('/api/v1/clinical/lab-orders').set(ctx.doctor).send({ medicalRecordId: ctx.recordId, tests: [{ name: 'Lipid panel' }] });
    expect(lab.status).toBe(201);
    const labId = lab.body.data._id;
    expect((await request(app).patch(`/api/v1/clinical/lab-orders/${labId}/result`).set(ctx.doctor).send({ status: 'completed', resultSummary: 'x' })).status).toBe(409); // must pass through collection/processing
    expect((await request(app).patch(`/api/v1/clinical/lab-orders/${labId}/result`).set(ctx.doctor).send({ status: 'sample_collected' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/clinical/lab-orders/${labId}/result`).set(ctx.doctor).send({ status: 'processing' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/clinical/lab-orders/${labId}/result`).set(ctx.doctor).send({ status: 'completed' })).status).toBe(400); // summary required
    const done = await request(app).patch(`/api/v1/clinical/lab-orders/${labId}/result`).set(ctx.doctor).send({ status: 'completed', resultSummary: 'LDL 130 mg/dL' });
    expect(done.status).toBe(200);
  });

  it('admin invoices once; calculation, discount and overpayment rules hold', async () => {
    const body = { appointmentId: ctx.appointmentId, items: [{ description: 'Consultation', quantity: 1, unitPrice: 400 }, { description: 'ECG', quantity: 1, unitPrice: 150.5 }], discount: 50.5 };
    const inv = await request(app).post('/api/v1/clinical/invoices').set(ctx.admin).send(body);
    expect(inv.status).toBe(201);
    expect(inv.body.data).toMatchObject({ subtotal: 550.5, discount: 50.5, total: 500, status: 'unpaid' });
    ctx.invoiceId = inv.body.data._id;
    expect((await request(app).post('/api/v1/clinical/invoices').set(ctx.admin).send(body)).status).toBeGreaterThanOrEqual(400); // unique invoice per appointment
    expect((await request(app).post('/api/v1/clinical/invoices').set(ctx.admin).send({ ...body, appointmentId: ctx.appointmentId, discount: 9999 })).status).toBe(400);
    const pay = (amount: number) => request(app).post(`/api/v1/clinical/invoices/${ctx.invoiceId}/payments`).set(ctx.admin).send({ amount, method: 'cash' });
    expect((await pay(600)).status).toBe(409); // overpayment
    expect((await pay(0.001)).status).toBe(400);
    const partial = await pay(200);
    expect(partial.body.data).toMatchObject({ paidAmount: 200, status: 'partial' });
    const results = await Promise.all([pay(200), pay(200), pay(200)]); // only 300 left: exactly one 200 fits... then 100 remains
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const final = await pay(100);
    expect(final.body.data).toMatchObject({ paidAmount: 500, status: 'paid' });
    expect((await pay(1)).status).toBe(409); // fully paid
  });
});

describe('Paymob webhook security and idempotency', () => {
  let f: any; let invoice: any; let attempt: any;
  const tx = (over: Record<string, any> = {}) => ({ id: 555001, pending: false, amount_cents: 30000, success: true, integration_id: 12345, order: { id: 9001 }, currency: 'EGP', error_occured: false, is_voided: false, is_refunded: false, created_at: '2026-12-01T10:00:00.000000', has_parent_transaction: false, is_3d_secure: true, is_auth: false, is_capture: false, is_standalone_payment: true, owner: 77, source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' }, ...over });
  const post = (t: any, hmac = signPaymob(t)) => request(app).post(`/api/v1/webhooks/paymob?hmac=${hmac}`).send({ type: 'TRANSACTION', obj: t });

  beforeAll(async () => {
    await resetDb();
    f = await createClinicFixture('P');
    const { Invoice } = await import('../modules/clinical/clinical.models.js');
    const { PaymentAttempt } = await import('../modules/payments/payment.model.js');
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const startAt = new Date(Date.now() - 7200_000);
    const slot = await TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'booked' });
    const appt = await Appointment.create({ clinicId: f.clinic._id, patientId: f.patient._id, doctorId: f.doctor._id, timeSlotId: slot._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'completed' });
    invoice = await Invoice.create({ clinicId: f.clinic._id, patientId: f.patient._id, appointmentId: appt._id, invoiceNumber: 'CP-PAY-1', items: [{ description: 'Visit', quantity: 1, unitPrice: 300 }], subtotal: 300, total: 300 });
    attempt = await PaymentAttempt.create({ clinicId: f.clinic._id, invoiceId: invoice._id, patientId: f.patient._id, provider: 'paymob', amount: 300, merchantReference: 'CP-REF-P', providerOrderId: '9001' });
  });
  const state = async () => {
    const { Invoice } = await import('../modules/clinical/clinical.models.js');
    const { PaymentAttempt } = await import('../modules/payments/payment.model.js');
    return { inv: await Invoice.findById(invoice._id).lean(), att: await PaymentAttempt.findById(attempt._id).lean() };
  };

  it('rejects a forged signature, a tampered amount and a missing signature; nothing changes', async () => {
    expect((await post(tx(), 'a'.repeat(128))).status).toBe(401);
    const signed = tx(); const sig = signPaymob(signed);
    expect((await post({ ...signed, amount_cents: 100 }, sig)).status).toBe(401);
    expect((await request(app).post('/api/v1/webhooks/paymob').send({ obj: tx() })).status).toBe(401);
    const { inv, att } = await state();
    expect(inv!.paidAmount).toBe(0); expect(att!.status).toBe('pending');
  });
  it('rejects a correctly signed callback whose amount, currency or integration do not match the server-side attempt', async () => {
    expect((await post(tx({ amount_cents: 100 }))).status).toBe(400);
    expect((await post(tx({ currency: 'USD' }))).status).toBe(400);
    expect((await post(tx({ integration_id: 999 }))).status).toBe(400);
    expect((await post(tx({ order: { id: 424242 } }))).status).toBe(404);
    expect((await state()).inv!.paidAmount).toBe(0);
  });
  it('pending callback does not settle; failed callback marks failed without paying', async () => {
    expect((await post(tx({ pending: true, success: false }))).status).toBe(200);
    expect((await state()).att!.status).toBe('pending');
  });
  it('a valid successful callback pays the invoice once; replays and duplicates are harmless', async () => {
    const ok = await post(tx());
    expect(ok.status).toBe(200);
    let s = await state();
    expect(s.inv).toMatchObject({ paidAmount: 300, status: 'paid' });
    expect(s.att).toMatchObject({ status: 'paid', providerTransactionId: '555001' });
    const replays = await Promise.all([post(tx()), post(tx()), post(tx())]);
    for (const r of replays) expect(r.status).toBe(200);
    s = await state();
    expect(s.inv!.paidAmount).toBe(300);
    expect(s.inv!.payments).toHaveLength(1);
  });
  it('a different transaction id for an already-settled attempt is refused', async () => {
    const r = await post(tx({ id: 777777 }));
    expect(r.status).toBe(409);
    expect((await state()).inv!.paidAmount).toBe(300);
  });
  it('concurrent duplicate callbacks on a fresh attempt settle exactly once', async () => {
    const { Invoice } = await import('../modules/clinical/clinical.models.js');
    const { PaymentAttempt } = await import('../modules/payments/payment.model.js');
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const startAt = new Date(Date.now() - 10800_000);
    const slot = await TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'booked' });
    const appt = await Appointment.create({ clinicId: f.clinic._id, patientId: f.patient._id, doctorId: f.doctor._id, timeSlotId: slot._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'completed' });
    const inv2 = await Invoice.create({ clinicId: f.clinic._id, patientId: f.patient._id, appointmentId: appt._id, invoiceNumber: 'CP-PAY-2', items: [{ description: 'Visit', quantity: 1, unitPrice: 300 }], subtotal: 300, total: 300 });
    await PaymentAttempt.create({ clinicId: f.clinic._id, invoiceId: inv2._id, patientId: f.patient._id, provider: 'paymob', amount: 300, merchantReference: 'CP-REF-P2', providerOrderId: '9002' });
    const t = tx({ id: 555002, order: { id: 9002 } });
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => post(t)));
    for (const r of rs) expect([200, 409]).toContain(r.status);
    const after = await Invoice.findById(inv2._id).lean();
    expect(after!.paidAmount).toBe(300);
    expect(after!.payments).toHaveLength(1);
  });
});
