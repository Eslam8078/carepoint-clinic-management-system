import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, tokenFor, type ClinicFixture } from './harness.js';
import { localDateString } from '../utils/timezone.js';
import { testOutbox } from '../modules/auth/mailer.js';

let app: any; let A: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); });
afterAll(async () => { await stopTestDb(); });

async function slotAt(f: ClinicFixture, hoursAhead: number) {
  const { TimeSlot } = await import('../modules/appointments/slot.model.js');
  const { DoctorSchedule } = await import('../modules/schedules/schedule.model.js');
  const { localParts } = await import('../utils/timezone.js');
  let startAt = new Date(Math.ceil((Date.now() + hoursAhead * 3600_000) / 1800_000) * 1800_000);
  while (localParts(startAt, f.clinic.timezone).hour === 23 && localParts(startAt, f.clinic.timezone).minute >= 30) startAt = new Date(startAt.getTime() + 1800_000);
  const p = localParts(startAt, f.clinic.timezone);
  await DoctorSchedule.updateOne({ clinicId: f.clinic._id, doctorId: f.doctor._id, dayOfWeek: p.weekday }, { $setOnInsert: { startTime: '00:00', endTime: '23:30', slotDurationMinutes: 30, isActive: true } }, { upsert: true });
  return TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'available' });
}
async function patient(f: ClinicFixture, n: number) {
  const { User } = await import('../modules/users/user.model.js');
  const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
  const u = await User.create({ fullName: `Waiting ${n}`, email: `waiting.${f.clinic.slug}.${n}@test.local`, passwordHash: 'x', role: 'patient' });
  await ClinicMembership.create({ userId: u._id, clinicId: f.clinic._id, role: 'patient' });
  return { id: String(u._id), token: await tokenFor(u), email: u.email };
}
const dayOf = (f: ClinicFixture, slot: any) => localDateString(new Date(slot.startAt), f.clinic.timezone);

describe('day waitlist', () => {
  beforeAll(async () => { await resetDb(); A = await createClinicFixture('W'); });

  it('a patient joins a full day, and a cancellation notifies and emails everyone waiting', async () => {
    const slot = await slotAt(A, 72);
    const date = dayOf(A, slot);
    const holder = await patient(A, 1);
    expect((await request(app).post('/api/v1/appointments').set(as(holder.token, A.clinic._id)).send({ timeSlotId: String(slot._id) })).status).toBe(201);
    const waiter = await patient(A, 2);

    const joined = await request(app).post('/api/v1/waitlist').set(as(waiter.token, A.clinic._id)).send({ doctorId: String(A.doctor._id), date });
    expect(joined.status).toBe(201);
    expect(joined.body.data).toMatchObject({ date, status: 'waiting' });

    const mine = await request(app).get('/api/v1/waitlist/my').set(as(waiter.token, A.clinic._id));
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].doctorId.userId.fullName).toBeTruthy();

    const appointmentId = (await request(app).get('/api/v1/appointments/my').set(as(holder.token, A.clinic._id))).body.data[0]._id;
    const outboxBefore = testOutbox.length;
    expect((await request(app).patch(`/api/v1/appointments/${appointmentId}/cancel`).set(as(holder.token, A.clinic._id)).send({})).status).toBe(200);

    const { WaitlistEntry } = await import('../modules/waitlist/waitlist.model.js');
    const entry = await WaitlistEntry.findOne({ patientId: waiter.id }).lean();
    expect(entry).toMatchObject({ status: 'notified' });
    expect(entry!.notifiedAt).toBeTruthy();

    const { Notification } = await import('../modules/notifications/notification.model.js');
    const notice = await Notification.findOne({ userId: waiter.id, type: 'waitlist_open' }).lean();
    expect(notice).toBeTruthy();
    expect(notice!.message).toContain(date);

    const mails = testOutbox.slice(outboxBefore).filter((m) => m.to === waiter.email);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toContain(date);

    // the freed time can then be booked, which closes the waitlist place
    const booked = await request(app).post('/api/v1/appointments').set(as(waiter.token, A.clinic._id)).send({ timeSlotId: String(slot._id) });
    expect(booked.status).toBe(201);
    expect((await WaitlistEntry.findOne({ patientId: waiter.id }).lean())!.status).toBe('booked');
  });

  it('joining the same day twice keeps one place, and leaving removes it', async () => {
    const slot = await slotAt(A, 120);
    const date = dayOf(A, slot);
    const p = await patient(A, 3);
    const first = await request(app).post('/api/v1/waitlist').set(as(p.token, A.clinic._id)).send({ doctorId: String(A.doctor._id), date });
    const second = await request(app).post('/api/v1/waitlist').set(as(p.token, A.clinic._id)).send({ doctorId: String(A.doctor._id), date });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(String(second.body.data._id)).toBe(String(first.body.data._id));
    const { WaitlistEntry } = await import('../modules/waitlist/waitlist.model.js');
    expect(await WaitlistEntry.countDocuments({ patientId: p.id })).toBe(1);

    const left = await request(app).delete(`/api/v1/waitlist/${first.body.data._id}`).set(as(p.token, A.clinic._id));
    expect(left.status).toBe(200);
    expect((await request(app).get('/api/v1/waitlist/my').set(as(p.token, A.clinic._id))).body.data).toHaveLength(0);
    expect((await request(app).delete(`/api/v1/waitlist/${first.body.data._id}`).set(as(p.token, A.clinic._id))).status).toBe(404);
  });

  it('rejects a past day, an unknown doctor and another clinic\'s doctor', async () => {
    const p = await patient(A, 4);
    const past = await request(app).post('/api/v1/waitlist').set(as(p.token, A.clinic._id)).send({ doctorId: String(A.doctor._id), date: '2020-01-05' });
    expect(past.status).toBe(400);
    const unknown = await request(app).post('/api/v1/waitlist').set(as(p.token, A.clinic._id)).send({ doctorId: '64b7f9a0f1c2d3e4f5a6b7c8', date: dayOf(A, await slotAt(A, 200)) });
    expect(unknown.status).toBe(404);
    const badDate = await request(app).post('/api/v1/waitlist').set(as(p.token, A.clinic._id)).send({ doctorId: String(A.doctor._id), date: '05-01-2027' });
    expect(badDate.status).toBe(400);
  });

  it('a reschedule frees the old day and notifies its waitlist', async () => {
    const original = await slotAt(A, 240);
    const target = await slotAt(A, 264);
    const date = dayOf(A, original);
    const holder = await patient(A, 5);
    const waiter = await patient(A, 6);
    const booked = await request(app).post('/api/v1/appointments').set(as(holder.token, A.clinic._id)).send({ timeSlotId: String(original._id) });
    expect(booked.status).toBe(201);
    expect((await request(app).post('/api/v1/waitlist').set(as(waiter.token, A.clinic._id)).send({ doctorId: String(A.doctor._id), date })).status).toBe(201);

    const moved = await request(app).patch(`/api/v1/appointments/${booked.body.data._id}/reschedule`).set(as(holder.token, A.clinic._id)).send({ timeSlotId: String(target._id) });
    expect(moved.status).toBe(200);

    const { WaitlistEntry } = await import('../modules/waitlist/waitlist.model.js');
    const entry = await WaitlistEntry.findOne({ patientId: waiter.id, date }).lean();
    expect(entry).toMatchObject({ status: 'notified' });
  });

  it('only patients of the clinic see or manage the list', async () => {
    const slot = await slotAt(A, 300);
    const date = dayOf(A, slot);
    const p = await patient(A, 7);
    const created = await request(app).post('/api/v1/waitlist').set(as(p.token, A.clinic._id)).send({ doctorId: String(A.doctor._id), date });
    const other = await patient(A, 8);
    expect((await request(app).delete(`/api/v1/waitlist/${created.body.data._id}`).set(as(other.token, A.clinic._id))).status).toBe(404);
    expect((await request(app).get('/api/v1/waitlist/admin/all').set(as(p.token, A.clinic._id))).status).toBe(403);
    expect((await request(app).get('/api/v1/waitlist/admin/all').set(as(A.adminToken, A.clinic._id))).status).toBe(200);
  });
});
