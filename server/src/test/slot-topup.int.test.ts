process.env.CRON_SECRET = process.env.CRON_SECRET || 'test-cron-secret-0123456789';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); A = await createClinicFixture('TOPUP'); });
afterAll(async () => { await stopTestDb(); });

const { topUpUpcomingSlots } = await import('../modules/schedules/slot-topup.service.js');

async function weeklySchedule(f: ClinicFixture) {
  const { DoctorSchedule } = await import('../modules/schedules/schedule.model.js');
  await DoctorSchedule.create([1, 2, 3, 4, 5].map((dayOfWeek) => ({ clinicId: f.clinic._id, doctorId: f.doctor._id, dayOfWeek, startTime: '09:00', endTime: '12:00', slotDurationMinutes: 30, isActive: true })));
}

describe('daily slot top-up', () => {
  it('fills an empty calendar for the whole window, then adds nothing on a second run', async () => {
    await weeklySchedule(A);
    const first = await topUpUpcomingSlots();
    expect(first.doctorsToppedUp).toBe(1);
    expect(first.failures).toEqual([]);
    expect(first.candidates).toBeGreaterThan(0);

    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const created = await TimeSlot.countDocuments({ clinicId: A.clinic._id, doctorId: A.doctor._id, status: 'available' });
    expect(created).toBe(first.candidates);

    // every slot sits inside a working block, at a 30-minute step, and in the future
    const slots = await TimeSlot.find({ clinicId: A.clinic._id, doctorId: A.doctor._id }).select('startAt endAt').lean();
    const { localParts } = await import('../utils/timezone.js');
    for (const slot of slots) {
      const p = localParts(new Date(slot.startAt), A.clinic.timezone);
      expect([1, 2, 3, 4, 5]).toContain(p.weekday);
      expect(p.hour).toBeGreaterThanOrEqual(9);
      expect(p.hour).toBeLessThan(12);
      expect(p.minute % 30).toBe(0);
      expect(new Date(slot.endAt).getTime() - new Date(slot.startAt).getTime()).toBe(1800_000);
      expect(new Date(slot.startAt).getTime()).toBeGreaterThan(Date.now());
    }

    const second = await topUpUpcomingSlots();
    expect(second.doctorsToppedUp).toBe(0);
    expect(second.doctorsSkipped).toBe(1);
    expect(await TimeSlot.countDocuments({ clinicId: A.clinic._id, doctorId: A.doctor._id })).toBe(created);
  });

  it('leaves a doctor alone while their calendar already runs far enough ahead', async () => {
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const before = await TimeSlot.countDocuments({ clinicId: A.clinic._id, doctorId: A.doctor._id });
    const run = await topUpUpcomingSlots({ minHorizonDays: 3 });
    expect(run.doctorsToppedUp).toBe(0);
    expect(await TimeSlot.countDocuments({ clinicId: A.clinic._id, doctorId: A.doctor._id })).toBe(before);
  });

  it('skips a doctor who has no active schedule, and one who is not accepting appointments', async () => {
    const B = await createClinicFixture('TOPUPB');
    const noSchedule = await topUpUpcomingSlots();
    expect(noSchedule.doctorsChecked).toBeGreaterThanOrEqual(2);
    expect(noSchedule.doctorsToppedUp).toBe(0);

    await weeklySchedule(B);
    const { Doctor } = await import('../modules/doctors/doctor.model.js');
    await Doctor.updateOne({ _id: B.doctor._id }, { $set: { isAcceptingAppointments: false } });
    const paused = await topUpUpcomingSlots();
    expect(paused.doctorsToppedUp).toBe(0);
  });

  it('the scheduled endpoint needs the cron bearer token', async () => {
    expect((await request(app).get('/api/v1/internal/slots/run')).status).toBe(401);
    expect((await request(app).get('/api/v1/internal/slots/run').set('Authorization', 'Bearer wrong-secret-value')).status).toBe(401);
    const ok = await request(app).get('/api/v1/internal/slots/run').set('Authorization', `Bearer ${process.env.CRON_SECRET}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ clinics: expect.any(Number), doctorsChecked: expect.any(Number) });
  });
});
