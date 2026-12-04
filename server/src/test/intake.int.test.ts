import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture; let B: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); A = await createClinicFixture('IA'); B = await createClinicFixture('IB'); });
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
const book = (f: ClinicFixture, slot: any, body: Record<string, unknown> = {}) =>
  request(app).post('/api/v1/appointments').set(as(f.patientToken, f.clinic._id)).send({ timeSlotId: String(slot._id), ...body });
const addQuestion = (f: ClinicFixture, body: Record<string, unknown>) =>
  request(app).post('/api/v1/intake/admin/questions').set(as(f.adminToken, f.clinic._id)).send({ specialtyId: String(f.specialty._id), ...body });

describe('pre-visit intake questions', () => {
  let single: any; let multi: any; let optional: any;

  it('admin creates questions; patients and doctors cannot', async () => {
    const r1 = await addQuestion(A, { text: 'How long have you had the problem?', options: ['Less than a week', '1-4 weeks', 'Over a month'], required: true, order: 1 });
    expect(r1.status).toBe(201); single = r1.body.data;
    const r2 = await addQuestion(A, { text: 'Which symptoms do you have?', options: ['Fever', 'Cough', 'Pain'], allowMultiple: true, order: 2 });
    expect(r2.status).toBe(201); multi = r2.body.data;
    const r3 = await addQuestion(A, { text: 'Do you take regular medication?', options: ['Yes', 'No'], order: 3, required: false });
    optional = r3.body.data;
    expect((await request(app).post('/api/v1/intake/admin/questions').set(as(A.patientToken, A.clinic._id)).send({ specialtyId: String(A.specialty._id), text: 'Hack?', options: ['a', 'b'] })).status).toBe(403);
    expect((await request(app).post('/api/v1/intake/admin/questions').set(as(A.doctorToken, A.clinic._id)).send({ specialtyId: String(A.specialty._id), text: 'Hack?', options: ['a', 'b'] })).status).toBe(403);
  });

  it('rejects bad definitions (one option, duplicates, other clinic specialty)', async () => {
    expect((await addQuestion(A, { text: 'Only one?', options: ['x'] })).status).toBe(400);
    expect((await addQuestion(A, { text: 'Dupes?', options: ['x', 'X'] })).status).toBe(400);
    const cross = await request(app).post('/api/v1/intake/admin/questions').set(as(A.adminToken, A.clinic._id)).send({ specialtyId: String(B.specialty._id), text: 'Wrong clinic?', options: ['a', 'b'] });
    expect(cross.status).toBe(400);
  });

  it('patient sees the active questions for the doctor, in order', async () => {
    const r = await request(app).get(`/api/v1/intake/questions?doctorId=${A.doctor._id}`).set(as(A.patientToken, A.clinic._id));
    expect(r.status).toBe(200);
    expect(r.body.data.map((q: any) => q.text)).toEqual([single.text, multi.text, optional.text]);
  });

  it('booking without a required answer fails and does not take the slot', async () => {
    const slot = await freeSlot(A, 48);
    const r = await book(A, slot, { intakeAnswers: [] });
    expect(r.status).toBe(400);
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    expect((await TimeSlot.findById(slot._id))!.status).toBe('available');
  });

  it('rejects invalid choices, two answers on a single-choice question, and foreign questions', async () => {
    const slot = await freeSlot(A, 60);
    expect((await book(A, slot, { intakeAnswers: [{ questionId: String(single._id), answers: ['Not an option'] }] })).status).toBe(400);
    expect((await book(A, slot, { intakeAnswers: [{ questionId: String(single._id), answers: ['Less than a week', '1-4 weeks'] }] })).status).toBe(400);
    const { IntakeQuestion } = await import('../modules/intake/intake.model.js');
    const foreign = await IntakeQuestion.create({ clinicId: B.clinic._id, specialtyId: B.specialty._id, text: 'Other clinic', options: ['a', 'b'] });
    expect((await book(A, slot, { intakeAnswers: [{ questionId: String(single._id), answers: ['1-4 weeks'] }, { questionId: String(foreign._id), answers: ['a'] }] })).status).toBe(400);
  });

  it('stores answers on the appointment and shows them to the doctor, not other clinics', async () => {
    const slot = await freeSlot(A, 72);
    const r = await book(A, slot, { reason: 'Checkup', intakeAnswers: [
      { questionId: String(multi._id), answers: ['Fever', 'Cough'] },
      { questionId: String(single._id), answers: ['1-4 weeks'] },
    ] });
    expect(r.status).toBe(201);
    const doc = await request(app).get('/api/v1/appointments/doctor/my').set(as(A.doctorToken, A.clinic._id));
    const appt = doc.body.data.find((a: any) => a._id === r.body.data._id);
    expect(appt.intakeAnswers).toEqual([
      { questionId: String(single._id), question: single.text, answers: ['1-4 weeks'] },
      { questionId: String(multi._id), question: multi.text, answers: ['Fever', 'Cough'] },
    ]);
  });

  it('later edits to a question do not change a past visit; inactive questions are no longer asked', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    await request(app).patch(`/api/v1/intake/admin/questions/${single._id}`).set(as(A.adminToken, A.clinic._id)).send({ text: 'Reworded question', isActive: false });
    const past = await Appointment.findOne({ clinicId: A.clinic._id, 'intakeAnswers.0': { $exists: true } }).lean();
    expect(past!.intakeAnswers[0].question).toBe(single.text);
    const r = await request(app).get(`/api/v1/intake/questions?doctorId=${A.doctor._id}`).set(as(A.patientToken, A.clinic._id));
    expect(r.body.data.map((q: any) => q.text)).toEqual([multi.text, optional.text]);
  });

  it('a clinic with no questions still books normally, and admins cannot edit other clinics', async () => {
    const slot = await freeSlot(B, 48);
    expect((await book(B, slot)).status).toBe(201);
    const del = await request(app).delete(`/api/v1/intake/admin/questions/${multi._id}`).set(as(B.adminToken, B.clinic._id));
    expect(del.status).toBe(404);
  });
});
