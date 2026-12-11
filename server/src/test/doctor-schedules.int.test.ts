import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, tokenFor, TEST_PASSWORD, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture; let otherDoctor: any; let otherDoctorToken: string;

/** The calendar date and weekday a week and a day ahead, which the slot generation runs on. */
const ahead = new Date(Date.now() + 8 * 86400_000);
const year = ahead.getUTCFullYear();
const month = ahead.getUTCMonth() + 1;
const day = ahead.getUTCDate();
const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

beforeAll(async () => {
  await startTestDb();
  app = await loadApp();
  await resetDb();
  A = await createClinicFixture('SC');
  const { User } = await import('../modules/users/user.model.js');
  const { Doctor } = await import('../modules/doctors/doctor.model.js');
  const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
  const user = await User.create({ fullName: 'Second Doctor', email: 'second.doctor@test.local', passwordHash: await bcrypt.hash(TEST_PASSWORD, 4), role: 'doctor' });
  await ClinicMembership.create({ userId: user._id, clinicId: A.clinic._id, role: 'doctor' });
  otherDoctor = await Doctor.create({ userId: user._id, specialtyIds: [A.specialty._id], consultationFee: 250 });
  otherDoctorToken = await tokenFor(user);
});
afterAll(async () => { await stopTestDb(); });

const addBlock = (token: string, doctorId: unknown, body: Record<string, unknown>) =>
  request(app).post(`/api/v1/schedules/doctors/${doctorId}`).set(as(token, A.clinic._id)).send(body);

describe('a doctor weekly schedule', () => {
  it('creates a working block and refuses one that overlaps it', async () => {
    const created = await addBlock(A.adminToken, A.doctor._id, { dayOfWeek: weekday, startTime: '09:00', endTime: '12:00', slotDurationMinutes: 30 });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ dayOfWeek: weekday, startTime: '09:00', endTime: '12:00', isActive: true });

    const overlap = await addBlock(A.adminToken, A.doctor._id, { dayOfWeek: weekday, startTime: '11:00', endTime: '13:00' });
    expect(overlap.status).toBe(409);

    // Touching but not overlapping is allowed.
    const touching = await addBlock(A.adminToken, A.doctor._id, { dayOfWeek: weekday, startTime: '12:00', endTime: '13:00' });
    expect(touching.status).toBe(201);

    const backwards = await addBlock(A.adminToken, A.doctor._id, { dayOfWeek: weekday, startTime: '15:00', endTime: '14:00' });
    expect(backwards.status).toBe(400);
  });

  it('lets a doctor edit their own block but never another doctor\'s', async () => {
    const own = await addBlock(A.doctorToken, A.doctor._id, { dayOfWeek: (weekday + 2) % 7, startTime: '10:00', endTime: '11:00' });
    expect(own.status).toBe(201);

    const foreignCreate = await addBlock(A.doctorToken, otherDoctor._id, { dayOfWeek: weekday, startTime: '09:00', endTime: '10:00' });
    expect(foreignCreate.status).toBe(403);

    const foreignList = await request(app).get(`/api/v1/schedules/doctors/${otherDoctor._id}`).set(as(A.doctorToken, A.clinic._id));
    expect(foreignList.status).toBe(403);

    const other = await addBlock(A.adminToken, otherDoctor._id, { dayOfWeek: weekday, startTime: '09:00', endTime: '10:00' });
    expect(other.status).toBe(201);
    const foreignEdit = await request(app).patch(`/api/v1/schedules/${other.body.data._id}`).set(as(A.doctorToken, A.clinic._id)).send({ endTime: '11:00' });
    expect(foreignEdit.status).toBe(403);
    const foreignDelete = await request(app).delete(`/api/v1/schedules/${other.body.data._id}`).set(as(A.doctorToken, A.clinic._id));
    expect(foreignDelete.status).toBe(403);

    const edit = await request(app).patch(`/api/v1/schedules/${own.body.data._id}`).set(as(A.doctorToken, A.clinic._id)).send({ endTime: '12:30' });
    expect(edit.status).toBe(200);
    expect(edit.body.data.endTime).toBe('12:30');
  });

  it('generates the free slots of a day, and running it again adds nothing', async () => {
    const first = await request(app).post(`/api/v1/schedules/doctors/${A.doctor._id}/generate-slots`).set(as(A.adminToken, A.clinic._id)).send({ from: date, to: date });
    expect(first.status).toBe(200);
    // 09:00-12:00 at 30 minutes is six slots, plus 12:00-13:00 is two more.
    expect(first.body.data).toMatchObject({ generatedCandidates: 8, timezone: 'Africa/Cairo', range: { from: date, to: date } });

    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const count = await TimeSlot.countDocuments({ clinicId: A.clinic._id, doctorId: A.doctor._id });
    expect(count).toBe(8);

    const second = await request(app).post(`/api/v1/schedules/doctors/${A.doctor._id}/generate-slots`).set(as(A.adminToken, A.clinic._id)).send({ from: date, to: date });
    expect(second.status).toBe(200);
    expect(await TimeSlot.countDocuments({ clinicId: A.clinic._id, doctorId: A.doctor._id })).toBe(8);

    const doctorRun = await request(app).post(`/api/v1/schedules/doctors/${A.doctor._id}/generate-slots`).set(as(A.doctorToken, A.clinic._id)).send({ from: date, to: date });
    expect(doctorRun.status).toBe(403);

    const tooWide = await request(app).post(`/api/v1/schedules/doctors/${A.doctor._id}/generate-slots`).set(as(A.adminToken, A.clinic._id)).send({ from: '2026-01-01', to: '2026-06-01' });
    expect(tooWide.status).toBe(400);
    const nonsense = await request(app).post(`/api/v1/schedules/doctors/${A.doctor._id}/generate-slots`).set(as(A.adminToken, A.clinic._id)).send({ from: '2026-02-30', to: '2026-03-02' });
    expect(nonsense.status).toBe(400);
  });

  it('offers those slots to a patient looking at the doctor\'s availability', async () => {
    const res = await request(app).get(`/api/v1/doctors/${A.doctor._id}/availability?date=${date}`).set(as(A.patientToken, A.clinic._id));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(8);
    expect(res.body.data.every((slot: any) => slot.status === 'available')).toBe(true);

    expect((await request(app).get(`/api/v1/doctors/${A.doctor._id}/availability?date=19-12-2026`).set(as(A.patientToken, A.clinic._id))).status).toBe(400);
    expect((await request(app).get(`/api/v1/doctors/${A.doctor._id}/availability?date=2026-02-30`).set(as(A.patientToken, A.clinic._id))).status).toBe(400);
    expect((await request(app).get(`/api/v1/doctors/not-an-id/availability?date=${date}`).set(as(A.patientToken, A.clinic._id))).status).toBe(400);
  });

  it('refuses to delete a block while a visit is still booked, then clears the free slots it made', async () => {
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const { DoctorSchedule } = await import('../modules/schedules/schedule.model.js');
    const morning = await DoctorSchedule.findOne({ clinicId: A.clinic._id, doctorId: A.doctor._id, startTime: '09:00' }).lean();

    const booked = await TimeSlot.create({
      clinicId: A.clinic._id, doctorId: A.doctor._id,
      startAt: new Date(Date.now() + 3600_000), endAt: new Date(Date.now() + 5400_000), status: 'booked',
    });
    const refused = await request(app).delete(`/api/v1/schedules/${morning!._id}`).set(as(A.adminToken, A.clinic._id));
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('booked slot');

    await TimeSlot.deleteOne({ _id: booked._id });
    const deleted = await request(app).delete(`/api/v1/schedules/${morning!._id}`).set(as(A.adminToken, A.clinic._id));
    expect(deleted.status).toBe(200);
    expect(await DoctorSchedule.countDocuments({ _id: morning!._id })).toBe(0);

    // The six morning slots are gone; the two 12:00-13:00 slots stay.
    const left = await TimeSlot.find({ clinicId: A.clinic._id, doctorId: A.doctor._id, status: 'available' }).lean();
    expect(left.length).toBe(2);
  });
});

describe('the doctor workspace', () => {
  it('lists the doctors of the clinic with their rating', async () => {
    const res = await request(app).get('/api/v1/doctors').set(as(A.patientToken, A.clinic._id));
    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ page: 1, total: 2 });
    expect(res.body.data.map((d: any) => d.userId.fullName).sort()).toEqual(['Doctor SC', 'Second Doctor']);
    expect(res.body.data[0].rating).toMatchObject({ averageRating: 0, reviewCount: 0 });
  });

  it('reports the doctor\'s own statistics', async () => {
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { DoctorReview } = await import('../modules/clinical/clinical.models.js');
    const later = new Date(Date.now() + 2 * 86400_000);
    const earlier = new Date(Date.now() - 2 * 86400_000);
    const earlierStill = new Date(Date.now() - 3 * 86400_000);
    for (const [status, startAt] of [['confirmed', later], ['completed', earlier], ['no_show', earlierStill]] as const) {
      const slot = await TimeSlot.create({ clinicId: A.clinic._id, doctorId: A.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'booked' });
      await Appointment.create({ clinicId: A.clinic._id, patientId: A.patient._id, doctorId: A.doctor._id, timeSlotId: slot._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status });
    }
    await DoctorReview.create({ clinicId: A.clinic._id, patientId: A.patient._id, doctorId: A.doctor._id, appointmentId: (await Appointment.findOne({ status: 'completed' }).lean())!._id, rating: 4, status: 'approved' });
    await DoctorReview.create({ clinicId: A.clinic._id, patientId: A.patient._id, doctorId: A.doctor._id, appointmentId: (await Appointment.findOne({ status: 'no_show' }).lean())!._id, rating: 1, status: 'pending' });

    const res = await request(app).get('/api/v1/doctors/me/statistics').set(as(A.doctorToken, A.clinic._id));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ totalAppointments: 3, upcomingAppointments: 1, completedVisits: 1, uniquePatients: 1, averageRating: 4, reviewCount: 1 });

    expect((await request(app).get('/api/v1/doctors/me/statistics').set(as(A.patientToken, A.clinic._id))).status).toBe(403);
  });

  it('lets a doctor edit their professional profile and records it', async () => {
    const res = await request(app).patch('/api/v1/doctors/me/profile').set(as(A.doctorToken, A.clinic._id)).send({ bio: 'Fifteen years of internal medicine.', consultationDurationMinutes: 45 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ bio: 'Fifteen years of internal medicine.', consultationDurationMinutes: 45 });

    const { AuditLog } = await import('../modules/clinical/clinical.models.js');
    expect(await AuditLog.countDocuments({ clinicId: A.clinic._id, action: 'doctor_profile_updated' })).toBe(1);

    const unknown = await request(app).patch('/api/v1/doctors/me/profile').set(as(A.doctorToken, A.clinic._id)).send({ consultationFee: 1 });
    expect(unknown.status).toBe(400);
    const empty = await request(app).patch('/api/v1/doctors/me/profile').set(as(A.doctorToken, A.clinic._id)).send({});
    expect(empty.status).toBe(400);
    const tooLong = await request(app).patch('/api/v1/doctors/me/profile').set(as(A.doctorToken, A.clinic._id)).send({ bio: 'x'.repeat(2001) });
    expect(tooLong.status).toBe(400);
    const patient = await request(app).patch('/api/v1/doctors/me/profile').set(as(A.patientToken, A.clinic._id)).send({ bio: 'nope' });
    expect(patient.status).toBe(403);
  });
});
