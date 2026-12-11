import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture; let B: ClinicFixture;

beforeAll(async () => {
  await startTestDb();
  app = await loadApp();
  await resetDb();
  A = await createClinicFixture('RP');
  B = await createClinicFixture('RQ');
});
afterAll(async () => { await stopTestDb(); });

/** A booked slot plus the appointment on it, so invoices have a real visit behind them. */
async function visit(f: ClinicFixture, status: string, startAt: Date) {
  const { TimeSlot } = await import('../modules/appointments/slot.model.js');
  const { Appointment } = await import('../modules/appointments/appointment.model.js');
  const endAt = new Date(startAt.getTime() + 1800_000);
  const slot = await TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt, status: 'booked' });
  return Appointment.create({ clinicId: f.clinic._id, patientId: f.patient._id, doctorId: f.doctor._id, timeSlotId: slot._id, startAt, endAt, status });
}

describe('the administrator reports', () => {
  it('summarises the clinic and keeps void invoices out of the money totals', async () => {
    const { Invoice } = await import('../modules/clinical/clinical.models.js');
    const upcoming = await visit(A, 'confirmed', new Date(Date.now() + 2 * 3600_000));
    const done = await visit(A, 'completed', new Date(Date.now() - 2 * 3600_000));
    await Invoice.create([
      { clinicId: A.clinic._id, patientId: A.patient._id, appointmentId: upcoming._id, invoiceNumber: 'RP-1', items: [{ description: 'Consultation', quantity: 1, unitPrice: 500 }], subtotal: 500, total: 500, paidAmount: 200, status: 'partial' },
      { clinicId: A.clinic._id, patientId: A.patient._id, appointmentId: done._id, invoiceNumber: 'RP-2', items: [{ description: 'Voided visit', quantity: 1, unitPrice: 300 }], subtotal: 300, total: 300, status: 'void' },
    ]);

    const summary = await request(app).get('/api/v1/admin/reports/summary').set(as(A.adminToken, A.clinic._id));
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({
      invoicedTotal: 500, collectedTotal: 200, completedAppointments: 1,
      monthAppointments: 2, patients: 1, doctors: 1,
    });
    expect(summary.body.data.statusCounts).toEqual(expect.arrayContaining([
      { _id: 'confirmed', count: 1 }, { _id: 'completed', count: 1 },
    ]));
    expect(typeof summary.body.data.generatedAt).toBe('string');

    const dashboard = await request(app).get('/api/v1/admin/dashboard').set(as(A.adminToken, A.clinic._id));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data).toMatchObject({ upcomingAppointments: 1, totalAppointments: 2, patients: 1, doctors: 1 });
  });

  it("never counts another clinic's visits or money", async () => {
    const summary = await request(app).get('/api/v1/admin/reports/summary').set(as(B.adminToken, B.clinic._id));
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({ invoicedTotal: 0, collectedTotal: 0, monthAppointments: 0, completedAppointments: 0 });
  });

  it('is closed to doctors and patients', async () => {
    for (const token of [A.doctorToken, A.patientToken]) {
      expect((await request(app).get('/api/v1/admin/reports/summary').set(as(token, A.clinic._id))).status).toBe(403);
      expect((await request(app).get('/api/v1/admin/dashboard').set(as(token, A.clinic._id))).status).toBe(403);
    }
  });
});

describe('notifications', () => {
  it('shows a user only their own notifications, with an unread count', async () => {
    const { Notification } = await import('../modules/notifications/notification.model.js');
    await Notification.create({ clinicId: A.clinic._id, userId: A.patient._id, title: 'Your visit is confirmed', message: 'Tomorrow at 10:30', type: 'appointment_booked' });
    await Notification.create({ clinicId: A.clinic._id, userId: A.doctorUser._id, title: 'Someone else', message: 'Not for the patient', type: 'system' });
    await Notification.create({ clinicId: B.clinic._id, userId: A.patient._id, title: 'Other clinic', message: 'Different tenant', type: 'system' });

    const mine = await request(app).get('/api/v1/notifications').set(as(A.patientToken, A.clinic._id));
    expect(mine.status).toBe(200);
    expect(mine.body.data.unreadCount).toBe(1);
    expect(mine.body.data.notifications.map((n: any) => n.title)).toEqual(['Your visit is confirmed']);

    const theirs = await request(app).get('/api/v1/notifications').set(as(A.doctorToken, A.clinic._id));
    expect(theirs.body.data.notifications.map((n: any) => n.title)).toEqual(['Someone else']);
  });

  it("marks one notification read, and refuses another user's", async () => {
    const { Notification } = await import('../modules/notifications/notification.model.js');
    const own = await Notification.findOne({ clinicId: A.clinic._id, userId: A.patient._id }).lean();

    const foreign = await request(app).patch(`/api/v1/notifications/${own!._id}/read`).set(as(A.doctorToken, A.clinic._id));
    expect(foreign.status).toBe(404);

    const read = await request(app).patch(`/api/v1/notifications/${own!._id}/read`).set(as(A.patientToken, A.clinic._id));
    expect(read.status).toBe(200);
    expect(read.body.data.readAt).toBeTruthy();

    const after = await request(app).get('/api/v1/notifications').set(as(A.patientToken, A.clinic._id));
    expect(after.body.data.unreadCount).toBe(0);

    expect((await request(app).patch('/api/v1/notifications/not-an-id/read').set(as(A.patientToken, A.clinic._id))).status).toBe(400);
  });

  it('marks everything read at once', async () => {
    const { Notification } = await import('../modules/notifications/notification.model.js');
    await Notification.create([
      { clinicId: A.clinic._id, userId: A.patient._id, title: 'One', message: 'm', type: 'system' },
      { clinicId: A.clinic._id, userId: A.patient._id, title: 'Two', message: 'm', type: 'system' },
    ]);
    const all = await request(app).patch('/api/v1/notifications/read-all').set(as(A.patientToken, A.clinic._id));
    expect(all.status).toBe(200);
    expect(all.body.data.updated).toBe(2);
    expect((await request(app).get('/api/v1/notifications').set(as(A.patientToken, A.clinic._id))).body.data.unreadCount).toBe(0);
  });
});

describe('specialties', () => {
  it('lists the active specialties of the active clinic only', async () => {
    const { Specialty } = await import('../modules/specialties/specialty.model.js');
    await Specialty.create({ clinicId: A.clinic._id, name: 'Cardiology', nameAr: 'قلب' });
    await Specialty.create({ clinicId: A.clinic._id, name: 'Retired', isActive: false });
    await Specialty.create({ clinicId: B.clinic._id, name: 'Dermatology' });

    const res = await request(app).get('/api/v1/specialties').set(as(A.patientToken, A.clinic._id));
    expect(res.status).toBe(200);
    const names = res.body.data.map((s: any) => s.name);
    expect(names).toContain('Cardiology');
    expect(names).toContain('General RP');
    expect(names).not.toContain('Retired');
    expect(names).not.toContain('Dermatology');
    expect(names).toEqual([...names].sort());
  });

  it('needs a signed-in user, and resolves the only clinic on its own', async () => {
    expect((await request(app).get('/api/v1/specialties')).status).toBe(401);
    // One active membership: the clinic does not have to be named.
    const single = await request(app).get('/api/v1/specialties').set({ Authorization: `Bearer ${A.patientToken}` });
    expect(single.status).toBe(200);
    expect(single.body.data.map((s: any) => s.name)).toContain('Cardiology');
  });
});
