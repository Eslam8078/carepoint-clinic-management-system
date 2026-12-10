import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, tokenFor, TEST_PASSWORD, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture; let B: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); });
afterAll(async () => { await stopTestDb(); });

async function freeSlot(f: ClinicFixture, hoursAhead = 48, status: 'available' | 'booked' = 'available') {
  const { TimeSlot } = await import('../modules/appointments/slot.model.js');
  const { DoctorSchedule } = await import('../modules/schedules/schedule.model.js');
  const { localParts } = await import('../utils/timezone.js');
  let startAt = new Date(Math.ceil((Date.now() + hoursAhead * 3600_000) / 1800_000) * 1800_000);
  // The test schedule ends at 23:30 clinic time, so a slot starting at 23:30 would cross midnight. Step past it so the suite does not depend on the hour it runs.
  while (localParts(startAt, f.clinic.timezone).hour === 23 && localParts(startAt, f.clinic.timezone).minute >= 30) startAt = new Date(startAt.getTime() + 1800_000);
  const p = localParts(startAt, f.clinic.timezone);
  // a schedule covering the whole local day so slotMatchesActiveSchedule passes
  await DoctorSchedule.updateOne({ clinicId: f.clinic._id, doctorId: f.doctor._id, dayOfWeek: p.weekday }, { $setOnInsert: { startTime: '00:00', endTime: '23:30', slotDurationMinutes: 30, isActive: true } }, { upsert: true });
  return TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status });
}
async function extraPatient(f: ClinicFixture, n: number) {
  const { User } = await import('../modules/users/user.model.js');
  const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
  const u = await User.create({ fullName: `Extra ${n}`, email: `extra.${f.clinic.slug}.${n}@test.local`, passwordHash: 'x', role: 'patient' });
  await ClinicMembership.create({ userId: u._id, clinicId: f.clinic._id, role: 'patient' });
  return await tokenFor(u);
}

describe('appointment concurrency (real MongoDB replica set transactions)', () => {
  beforeAll(async () => { await resetDb(); A = await createClinicFixture('A'); B = await createClinicFixture('B'); });

  it('two or more patients booking the same slot at once: exactly one wins', async () => {
    const slot = await freeSlot(A);
    const tokens = [A.patientToken, ...(await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => extraPatient(A, n))))];
    const results = await Promise.all(tokens.map((t) => request(app).post('/api/v1/appointments').set(as(t, A.clinic._id)).send({ timeSlotId: String(slot._id) })));
    const codes = results.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(tokens.length - 1);
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    expect(await Appointment.countDocuments({ timeSlotId: slot._id, status: 'confirmed' })).toBe(1);
    const s = await TimeSlot.findById(slot._id);
    expect(s!.status).toBe('booked');
    expect(s!.appointmentId).toBeTruthy();
  });

  it('the same patient double-submitting the same booking creates one appointment', async () => {
    const slot = await freeSlot(A, 72);
    const results = await Promise.all([1, 2, 3].map(() => request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(slot._id) })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    expect(await Appointment.countDocuments({ timeSlotId: slot._id })).toBe(1);
  });

  it('simultaneous cancel and booking of the same slot never leaves an inconsistent state', async () => {
    const slot = await freeSlot(A, 96);
    const first = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(slot._id) });
    expect(first.status).toBe(201);
    const other = await extraPatient(A, 50);
    const [cancel, book] = await Promise.all([
      request(app).patch(`/api/v1/appointments/${first.body.data._id}/cancel`).set(as(A.patientToken, A.clinic._id)).send({}),
      request(app).post('/api/v1/appointments').set(as(other, A.clinic._id)).send({ timeSlotId: String(slot._id) }),
    ]);
    expect(cancel.status).toBe(200);
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const active = await Appointment.countDocuments({ timeSlotId: slot._id, status: 'confirmed' });
    const s = await TimeSlot.findById(slot._id);
    expect(active).toBeLessThanOrEqual(1);
    expect(s!.status).toBe(active === 1 ? 'booked' : 'available');
    expect([201, 409]).toContain(book.status);
  });

  it('two patients rescheduling into the same slot: exactly one wins and the loser keeps their original slot', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const s1 = await freeSlot(A, 120); const s2 = await freeSlot(A, 121); const target = await freeSlot(A, 122);
    const p2 = await extraPatient(A, 60);
    const a1 = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(s1._id) });
    const a2 = await request(app).post('/api/v1/appointments').set(as(p2, A.clinic._id)).send({ timeSlotId: String(s2._id) });
    const [r1, r2] = await Promise.all([
      request(app).patch(`/api/v1/appointments/${a1.body.data._id}/reschedule`).set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(target._id) }),
      request(app).patch(`/api/v1/appointments/${a2.body.data._id}/reschedule`).set(as(p2, A.clinic._id)).send({ timeSlotId: String(target._id) }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(await Appointment.countDocuments({ timeSlotId: target._id, status: 'confirmed' })).toBe(1);
    const loser = r1.status === 409 ? a1 : a2; const loserSlot = r1.status === 409 ? s1 : s2;
    const kept = await Appointment.findById(loser.body.data._id);
    expect(String(kept!.timeSlotId)).toBe(String(loserSlot._id));
    expect((await TimeSlot.findById(loserSlot._id))!.status).toBe('booked');
  });

  it('rejects past slots, inactive doctors and suspended doctor memberships; rolls back the reservation', async () => {
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    const past = await TimeSlot.create({ clinicId: A.clinic._id, doctorId: A.doctor._id, startAt: new Date(Date.now() - 7200_000), endAt: new Date(Date.now() - 5400_000), status: 'available' });
    expect((await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(past._id) })).status).toBe(409);
    const slot = await freeSlot(A, 150);
    await ClinicMembership.updateOne({ userId: A.doctorUser._id, clinicId: A.clinic._id }, { status: 'suspended' });
    const res = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(slot._id) });
    expect(res.status).toBe(409);
    expect((await TimeSlot.findById(slot._id))!.status).toBe('available'); // transaction rolled back
    await ClinicMembership.updateOne({ userId: A.doctorUser._id, clinicId: A.clinic._id }, { status: 'active' });
  });

  it('enforces the clinic cancellation window', async () => {
    const { Clinic } = await import('../modules/tenancy/tenancy.models.js');
    await Clinic.updateOne({ _id: A.clinic._id }, { 'settings.cancellationWindowHours': 24 });
    const soon = await freeSlot(A, 6);
    const booked = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(soon._id) });
    expect(booked.status).toBe(201);
    const c = await request(app).patch(`/api/v1/appointments/${booked.body.data._id}/cancel`).set(as(A.patientToken, A.clinic._id)).send({});
    expect(c.status).toBe(409);
    await Clinic.updateOne({ _id: A.clinic._id }, { 'settings.cancellationWindowHours': 0 });
  });

  it('a doctor cannot be double-booked across two clinics at the same instant', async () => {
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    await ClinicMembership.create({ userId: A.doctorUser._id, clinicId: B.clinic._id, role: 'doctor' });
    const startAt = new Date(Math.ceil((Date.now() + 200 * 3600_000) / 1800_000) * 1800_000);
    await TimeSlot.create({ clinicId: A.clinic._id, doctorId: A.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'available' });
    await expect(TimeSlot.create({ clinicId: B.clinic._id, doctorId: A.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'available' })).rejects.toThrow(/duplicate key/);
  });
});

describe('slot generation uses the clinic timezone (DST-aware)', () => {
  it('generates Cairo wall-clock slots and reports them in clinic time', async () => {
    await resetDb();
    const C = await createClinicFixture('C', 'Africa/Cairo');
    const { DoctorSchedule } = await import('../modules/schedules/schedule.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const { localParts } = await import('../utils/timezone.js');
    for (let d = 0; d < 7; d++) await DoctorSchedule.create({ clinicId: C.clinic._id, doctorId: C.doctor._id, dayOfWeek: d, startTime: '09:00', endTime: '11:00', slotDurationMinutes: 30 });
    const from = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const res = await request(app).post(`/api/v1/schedules/doctors/${C.doctor._id}/generate-slots`).set(as(C.adminToken, C.clinic._id)).send({ from, to: from });
    expect(res.status).toBe(200);
    const slots = await TimeSlot.find({ clinicId: C.clinic._id }).sort({ startAt: 1 }).lean();
    expect(slots).toHaveLength(4);
    expect(slots.map((s) => { const p = localParts(s.startAt, 'Africa/Cairo'); return `${p.hour}:${String(p.minute).padStart(2, '0')}`; })).toEqual(['9:00', '9:30', '10:00', '10:30']);
    const again = await request(app).post(`/api/v1/schedules/doctors/${C.doctor._id}/generate-slots`).set(as(C.adminToken, C.clinic._id)).send({ from, to: from });
    expect(again.status).toBe(200);
    expect(await TimeSlot.countDocuments({ clinicId: C.clinic._id })).toBe(4); // idempotent
  });
});

describe('rescheduling a confirmed appointment', () => {
  beforeAll(async () => { await resetDb(); A = await createClinicFixture('R'); });

  it('moves the visit to the new slot and frees the old one', async () => {
    const original = await freeSlot(A, 120);
    const target = await freeSlot(A, 144);
    const booked = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(original._id) });
    expect(booked.status).toBe(201);

    const moved = await request(app).patch(`/api/v1/appointments/${booked.body.data._id}/reschedule`)
      .set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(target._id) });
    expect(moved.status).toBe(200);
    expect(String(moved.body.data.timeSlotId)).toBe(String(target._id));
    expect(new Date(moved.body.data.startAt).toISOString()).toBe(target.startAt.toISOString());

    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const oldSlot = await TimeSlot.findById(original._id).lean();
    const newSlot = await TimeSlot.findById(target._id).lean();
    expect(oldSlot).toMatchObject({ status: 'available' });
    expect(oldSlot!.appointmentId).toBeUndefined();
    expect(newSlot).toMatchObject({ status: 'booked' });
    expect(String(newSlot!.appointmentId)).toBe(String(booked.body.data._id));

    const other = await extraPatient(A, 90);
    const rebooked = await request(app).post('/api/v1/appointments').set(as(other, A.clinic._id)).send({ timeSlotId: String(original._id) });
    expect(rebooked.status).toBe(201);
  });

  it('refuses a slot another patient just took and leaves the appointment where it was', async () => {
    const mine = await freeSlot(A, 168);
    const contested = await freeSlot(A, 192);
    const booked = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(mine._id) });
    expect(booked.status).toBe(201);
    const other = await extraPatient(A, 91);
    expect((await request(app).post('/api/v1/appointments').set(as(other, A.clinic._id)).send({ timeSlotId: String(contested._id) })).status).toBe(201);

    const res = await request(app).patch(`/api/v1/appointments/${booked.body.data._id}/reschedule`)
      .set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(contested._id) });
    expect(res.status).toBe(409);

    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const still = await Appointment.findById(booked.body.data._id).lean();
    expect(String(still!.timeSlotId)).toBe(String(mine._id));
    expect((await TimeSlot.findById(mine._id).lean())!.status).toBe('booked');
  });

  it('cannot reschedule somebody else\'s appointment', async () => {
    const slot = await freeSlot(A, 216);
    const target = await freeSlot(A, 240);
    const booked = await request(app).post('/api/v1/appointments').set(as(A.patientToken, A.clinic._id)).send({ timeSlotId: String(slot._id) });
    const other = await extraPatient(A, 92);
    const res = await request(app).patch(`/api/v1/appointments/${booked.body.data._id}/reschedule`)
      .set(as(other, A.clinic._id)).send({ timeSlotId: String(target._id) });
    expect(res.status).toBe(404);
  });
});
