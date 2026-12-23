import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, tokenFor, TEST_PASSWORD, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture; let R: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); A = await createClinicFixture('FA'); R = await createClinicFixture('FR'); });
afterAll(async () => { await stopTestDb(); });

async function freeSlot(f: ClinicFixture, hoursAhead: number) {
  const { TimeSlot } = await import('../modules/appointments/slot.model.js');
  const { DoctorSchedule } = await import('../modules/schedules/schedule.model.js');
  const { localParts } = await import('../utils/timezone.js');
  let startAt = new Date(Math.ceil((Date.now() + hoursAhead * 3600_000) / 1800_000) * 1800_000);
  // The test schedule ends at 23:30 clinic time, so a slot starting at 23:30 would cross midnight. Step past it so the suite does not depend on the hour it runs.
  while (localParts(startAt, f.clinic.timezone).hour === 23 && localParts(startAt, f.clinic.timezone).minute >= 30) startAt = new Date(startAt.getTime() + 1800_000);
  const p = localParts(startAt, f.clinic.timezone);
  await DoctorSchedule.updateOne({ clinicId: f.clinic._id, doctorId: f.doctor._id, dayOfWeek: p.weekday }, { $setOnInsert: { startTime: '00:00', endTime: '23:30', slotDurationMinutes: 30, isActive: true } }, { upsert: true });
  return TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'available' });
}
const book = (f: ClinicFixture, token: string, slot: any, body: Record<string, unknown> = {}) =>
  request(app).post('/api/v1/appointments').set(as(token, f.clinic._id)).send({ timeSlotId: String(slot._id), ...body });
const addQuestion = (f: ClinicFixture, body: Record<string, unknown>) =>
  request(app).post('/api/v1/intake/admin/questions').set(as(f.adminToken, f.clinic._id)).send({ specialtyId: String(f.specialty._id), ...body });

async function secondPatient(f: ClinicFixture, email: string) {
  const { User } = await import('../modules/users/user.model.js');
  const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
  const bcrypt = (await import('bcryptjs')).default;
  const user = await User.create({ fullName: 'Second Patient', email, passwordHash: await bcrypt.hash(TEST_PASSWORD, 4), role: 'patient' });
  await ClinicMembership.create({ userId: user._id, clinicId: f.clinic._id, role: 'patient' });
  return { user, token: await tokenFor(user) };
}

/**
 * Pins an appointment to a fixed clinic hour on the current day. The live-queue tests assert on "today", and a
 * fixture built from `now + N hours` lands on tomorrow when the suite runs late, which made the whole file fail
 * after about 21:00 clinic time. Booking still happens through the API at a real future slot; only the clock the
 * queue reads is pinned, so the result is the same at 10:00 and at 23:00. Test data only, no product behaviour.
 */
async function pinToToday(f: ClinicFixture, appointmentId: unknown, hour: number, minute = 0) {
  const { Appointment } = await import('../modules/appointments/appointment.model.js');
  const { localParts, zonedWallTimeToUtc } = await import('../utils/timezone.js');
  const p = localParts(new Date(), f.clinic.timezone);
  const startAt = zonedWallTimeToUtc(p.year, p.month, p.day, hour, minute, f.clinic.timezone);
  if (!startAt) throw new Error(`Could not pin the fixture to ${hour}:${minute} in ${f.clinic.timezone}`);
  await Appointment.updateOne({ _id: appointmentId }, { $set: { startAt, endAt: new Date(startAt.getTime() + 30 * 60_000) } });
  return startAt;
}

let question: any;

describe('doctor summary and red-flag alerts', () => {

  it('only lets the admin mark red-flag options that exist among the answer options', async () => {
    const bad = await addQuestion(A, { text: 'Any warning signs?', options: ['Chest pain', 'None'], redFlagOptions: ['Chest pain', 'Not an option'], order: 1 });
    expect(bad.status).toBe(400);
    const ok = await addQuestion(A, { text: 'Any warning signs?', options: ['Chest pain', 'Shortness of breath', 'None'], redFlagOptions: ['Chest pain', 'Shortness of breath'], allowMultiple: true, required: true, order: 1 });
    expect(ok.status).toBe(201);
    question = ok.body.data;
    expect(question.redFlagOptions).toEqual(['Chest pain', 'Shortness of breath']);
  });

  it('summarises the answers for the doctor and flags the serious ones', async () => {
    const slot = await freeSlot(A, 30);
    const r = await book(A, A.patientToken, slot, { reason: 'Feeling unwell', intakeAnswers: [{ questionId: String(question._id), answers: ['Chest pain', 'Shortness of breath'] }] });
    expect(r.status).toBe(201);
    const created = r.body.data;
    expect(created.redFlags).toEqual([
      { question: question.text, answer: 'Chest pain' },
      { question: question.text, answer: 'Shortness of breath' },
    ]);
    expect(created.intakeSummary).toContain('RED FLAG: Chest pain; Shortness of breath.');
    expect(created.intakeSummary).toContain('Reason: Feeling unwell.');
    expect(created.intakeSummary).toContain('Any warning signs: Chest pain, Shortness of breath.');
    const doc = await request(app).get('/api/v1/appointments/doctor/my').set(as(A.doctorToken, A.clinic._id));
    const seen = doc.body.data.find((a: any) => a._id === created._id);
    expect(seen.intakeSummary).toBe(created.intakeSummary);
    expect(seen.redFlags).toHaveLength(2);
  });

  it('alerts the doctor with a notification, and stays quiet for answers that are not red flags', async () => {
    const alerts = await request(app).get('/api/v1/notifications').set(as(A.doctorToken, A.clinic._id));
    expect(alerts.status).toBe(200);
    const flagged = alerts.body.data.notifications.filter((n: any) => n.type === 'appointment_red_flag');
    expect(flagged).toHaveLength(1);
    expect(flagged[0].title).toBe('Red-flag alert');
    expect(flagged[0].message).toContain('Chest pain');

    const slot = await freeSlot(A, 34);
    const quiet = await book(A, A.patientToken, slot, { reason: 'Routine check', intakeAnswers: [{ questionId: String(question._id), answers: ['None'] }] });
    expect(quiet.status).toBe(201);
    expect(quiet.body.data.redFlags).toEqual([]);
    expect(quiet.body.data.intakeSummary).not.toContain('RED FLAG');
    const after = await request(app).get('/api/v1/notifications').set(as(A.doctorToken, A.clinic._id));
    expect(after.body.data.notifications.filter((n: any) => n.type === 'appointment_red_flag')).toHaveLength(1);
  });
});

describe('live queue', () => {
  let mine: any; let aheadSlot: any; let otherToken: string; let otherId: string;

  it('shows the patient their place among the patients checked in today', async () => {
    const other = await secondPatient(A, 'queue.other@test.local');
    otherToken = other.token; otherId = String(other.user._id);
    aheadSlot = await freeSlot(A, 2);
    mine = await freeSlot(A, 3);
    const answers = [{ questionId: String(question._id), answers: ['None'] }];
    expect((await book(A, otherToken, aheadSlot, { intakeAnswers: answers })).status).toBe(201);
    const booking = await book(A, A.patientToken, mine, { intakeAnswers: answers });
    expect(booking.status).toBe(201);
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    // Both visits are pinned inside today's clinic hours so the queue below is measured the same way at any hour.
    await pinToToday(A, (await Appointment.findOne({ timeSlotId: aheadSlot._id }).lean())!._id, 9, 0);
    await pinToToday(A, (await Appointment.findOne({ timeSlotId: mine._id }).lean())!._id, 9, 30);
    const myAppointment = await Appointment.findOne({ timeSlotId: mine._id }).lean();

    const notYet = await request(app).get(`/api/v1/appointments/${myAppointment!._id}/queue`).set(as(A.patientToken, A.clinic._id));
    expect(notYet.status).toBe(200);
    expect(notYet.body.data.inQueue).toBe(false);
    expect(notYet.body.data.position).toBeNull();

    // the clinic checks both patients in
    for (const id of [String((await Appointment.findOne({ timeSlotId: aheadSlot._id }).lean())!._id), String(myAppointment!._id)]) {
      const r = await request(app).patch(`/api/v1/appointments/${id}/doctor-status`).set(as(A.doctorToken, A.clinic._id)).send({ status: 'checked_in' });
      expect(r.status).toBe(200);
    }
    const queue = await request(app).get(`/api/v1/appointments/${myAppointment!._id}/queue`).set(as(A.patientToken, A.clinic._id));
    expect(queue.status).toBe(200);
    expect(queue.body.data.inQueue).toBe(true);
    expect(queue.body.data.position).toBe(2);
    expect(queue.body.data.ahead).toBe(1);
    expect(queue.body.data.serving).toBe(false);
    expect(queue.body.data.estimatedWaitMinutes).toBe(30);
    expect(queue.body.data.doctorName).toBe(A.doctorUser.fullName);
  });

  it('moves the patient forward when the doctor starts their visit', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const myAppointment = await Appointment.findOne({ timeSlotId: mine._id }).lean();
    const started = await request(app).patch(`/api/v1/appointments/${myAppointment!._id}/doctor-status`).set(as(A.doctorToken, A.clinic._id)).send({ status: 'in_progress' });
    expect(started.status).toBe(200);
    const queue = await request(app).get(`/api/v1/appointments/${myAppointment!._id}/queue`).set(as(A.patientToken, A.clinic._id));
    expect(queue.body.data.serving).toBe(true);
    expect(queue.body.data.position).toBe(1);
    expect(queue.body.data.ahead).toBe(0);
  });

  it('is patient-only and only for the patient’s own appointment', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const myAppointment = await Appointment.findOne({ timeSlotId: mine._id }).lean();
    expect((await request(app).get(`/api/v1/appointments/${myAppointment!._id}/queue`).set(as(A.doctorToken, A.clinic._id))).status).toBe(403);
    const other = await request(app).get(`/api/v1/appointments/${myAppointment!._id}/queue`).set(as(otherToken, A.clinic._id));
    expect(other.status).toBe(404);
    const unknown = await request(app).get('/api/v1/appointments/64b000000000000000000000/queue').set(as(A.patientToken, A.clinic._id));
    expect(unknown.status).toBe(404);
  });
});

describe('patient timeline', () => {
  it('merges visits, records, prescriptions and lab orders newest first for the patient only', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const visit = await Appointment.findOne({ clinicId: A.clinic._id, patientId: A.patient._id, status: 'in_progress' }).lean();
    expect(visit).toBeTruthy();
    for (const status of ['completed']) {
      const r = await request(app).patch(`/api/v1/appointments/${visit!._id}/doctor-status`).set(as(A.doctorToken, A.clinic._id)).send({ status });
      expect(r.status).toBe(200);
    }
    const record = await request(app).post('/api/v1/clinical/records').set(as(A.doctorToken, A.clinic._id)).send({ appointmentId: String(visit!._id), diagnosis: 'Chest pain under investigation', symptoms: 'Tightness when walking' });
    expect(record.status).toBe(201);
    expect((await request(app).post('/api/v1/clinical/prescriptions').set(as(A.doctorToken, A.clinic._id)).send({ medicalRecordId: record.body.data._id, items: [{ medication: 'Aspirin', dosage: '100 mg', frequency: 'Once daily', duration: '30 days' }] })).status).toBe(201);
    expect((await request(app).post('/api/v1/clinical/lab-orders').set(as(A.doctorToken, A.clinic._id)).send({ medicalRecordId: record.body.data._id, tests: [{ name: 'Troponin' }] })).status).toBe(201);

    const timeline = await request(app).get('/api/v1/clinical/timeline').set(as(A.patientToken, A.clinic._id));
    expect(timeline.status).toBe(200);
    const types = new Set(timeline.body.data.map((e: any) => e.type));
    expect(types).toEqual(new Set(['appointment', 'record', 'prescription', 'lab']));
    const dates = timeline.body.data.map((e: any) => new Date(e.at).getTime());
    expect([...dates].sort((a, b) => b - a)).toEqual(dates);
    expect(timeline.body.data.find((e: any) => e.type === 'record').title).toBe('Chest pain under investigation');
    expect(timeline.body.data.find((e: any) => e.type === 'lab').title).toBe('Troponin');

    expect((await request(app).get('/api/v1/clinical/timeline').set(as(A.doctorToken, A.clinic._id))).status).toBe(403);
    expect((await request(app).get('/api/v1/clinical/timeline').set(as(A.adminToken, A.clinic._id))).status).toBe(403);
    const other = await request(app).get('/api/v1/clinical/timeline').set(as(await (async () => { const { User } = await import('../modules/users/user.model.js'); const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js'); const bcrypt = (await import('bcryptjs')).default; const u = await User.create({ fullName: 'Timeline Outsider', email: 'timeline.outsider@test.local', passwordHash: await bcrypt.hash(TEST_PASSWORD, 4), role: 'patient' }); await ClinicMembership.create({ userId: u._id, clinicId: A.clinic._id, role: 'patient' }); return tokenFor(u); })(), A.clinic._id));
    expect(other.status).toBe(200);
    expect(other.body.data).toEqual([]);
  });
});

describe('appointment reminders by email', () => {
  it('sends one reminder per upcoming appointment and never repeats it', async () => {
    const { testOutbox } = await import('../modules/auth/mailer.js');
    const slot = await freeSlot(R, 5);
    const booking = await book(R, R.patientToken, slot, { reason: 'Reminder check' });
    expect(booking.status).toBe(201);
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    const first = await runDueReminders({ now: new Date() });
    expect(first.sent).toBeGreaterThanOrEqual(1);
    expect(first.failed).toBe(0);
    expect(first.skippedReason).toBeUndefined();
    const mail = testOutbox.filter((m) => m.to === R.patient.email);
    expect(mail).toHaveLength(1);
    expect(mail[0].subject).toContain('Reminder');
    expect(mail[0].text).toContain(R.doctorUser.fullName);

    const second = await runDueReminders({ now: new Date() });
    expect(second.sent).toBe(0);
    expect(testOutbox.filter((m) => m.to === R.patient.email)).toHaveLength(1);

    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const saved = await Appointment.findById(booking.body.data._id).lean();
    expect(saved!.reminderChannel).toBe('email');
    expect(saved!.reminderSentAt).toBeInstanceOf(Date);
  });

  it('marks nothing as sent when the email provider is not configured', async () => {
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    const slot = await freeSlot(R, 8);
    const booking = await book(R, R.patientToken, slot);
    expect(booking.status).toBe(201);
    const result = await runDueReminders({ now: new Date(), provider: { channel: 'email', isConfigured: () => false, send: async () => { throw new Error('should not send'); } } });
    expect(result.skippedReason).toBe('email_not_configured');
    expect(result.sent).toBe(0);
    expect(result.due).toBeGreaterThanOrEqual(1);
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const saved = await Appointment.findById(booking.body.data._id).lean();
    expect(saved!.reminderSentAt).toBeUndefined();
  });

  it('requires the cron secret and refuses a wrong one', async () => {
    const missing = await request(app).get('/api/v1/internal/reminders/run');
    expect(missing.status).toBe(401);
    const wrong = await request(app).get('/api/v1/internal/reminders/run').set({ Authorization: 'Bearer not-the-secret-at-all' });
    expect(wrong.status).toBe(401);
    const ok = await request(app).post('/api/v1/internal/reminders/run').set({ Authorization: `Bearer ${process.env.CRON_SECRET}` });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveProperty('sent');
  });
});
