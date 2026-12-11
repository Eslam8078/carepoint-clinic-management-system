import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb, stopTestDb, resetDb, createClinicFixture } from './harness.js';

let fixture: Awaited<ReturnType<typeof createClinicFixture>>;
beforeAll(async () => { await startTestDb(); await resetDb(); fixture = await createClinicFixture('RM'); });
afterAll(async () => { await stopTestDb(); });

type Sent = { to: string; subject: string; text: string };
const collector = () => {
  const sent: Sent[] = [];
  return { sent, provider: { channel: 'email' as const, isConfigured: () => true, send: async (m: Sent) => { sent.push(m); } } };
};

async function makeAppointment(startAt: Date, status = 'confirmed') {
  const { Appointment } = await import('../modules/appointments/appointment.model.js');
  const { TimeSlot } = await import('../modules/appointments/slot.model.js');
  const slot = await TimeSlot.create({ clinicId: fixture.clinic._id, doctorId: fixture.doctor._id, startAt, endAt: new Date(startAt.getTime() + 30 * 60_000), status: 'booked' });
  return Appointment.create({ clinicId: fixture.clinic._id, patientId: fixture.patient._id, doctorId: fixture.doctor._id, timeSlotId: slot._id, startAt, endAt: new Date(startAt.getTime() + 30 * 60_000), status });
}

describe('appointment reminders: a day before and an hour before', () => {
  const now = new Date('2027-03-01T09:00:00.000Z');

  it('sends the day-before email once, and nothing more until the visit is an hour away', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const visit = await makeAppointment(new Date(now.getTime() + 20 * 3600_000));
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    const mail = collector();
    const first = await runDueReminders({ now, provider: mail.provider });
    expect(first.dayBefore.sent).toBe(1);
    expect(first.hourBefore.sent).toBe(0);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe(fixture.patient.email);
    expect(mail.sent[0].subject).toContain('tomorrow');
    expect(mail.sent[0].text).toContain(fixture.doctorUser.fullName);

    const again = await runDueReminders({ now: new Date(now.getTime() + 60_000), provider: mail.provider });
    expect(again.sent).toBe(0); // never twice

    const saved = await Appointment.findById(visit._id).lean();
    expect(saved!.reminderSentAt).toBeInstanceOf(Date);
    expect(saved!.hourReminderSentAt).toBeUndefined();
  });

  it('says today, not tomorrow, when the visit is later the same clinic day', async () => {
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    // 09:50Z is 11:50 in Cairo, the same clinic day as "now" (09:00Z = 11:00 Cairo).
    await makeAppointment(new Date(now.getTime() + 50 * 60_000));
    const mail = collector();
    await runDueReminders({ now, provider: mail.provider });

    const dayBefore = mail.sent.find((m) => m.subject === `Reminder: your visit at ${fixture.clinic.name} is today`);
    expect(dayBefore).toBeTruthy();
    expect(dayBefore!.text).toContain('(clinic time), today');
    expect(mail.sent.some((m) => m.subject.includes('tomorrow'))).toBe(false);
  });

  it('sends the hour-before email when the visit is close, including for a visit booked the same hour', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const soon = await makeAppointment(new Date(now.getTime() + 40 * 60_000));
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    const mail = collector();
    const run = await runDueReminders({ now, provider: mail.provider });
    expect(run.hourBefore.sent).toBe(1);
    expect(mail.sent.map((m) => m.subject).some((s) => s.includes('in about an hour'))).toBe(true);
    const saved = await Appointment.findById(soon._id).lean();
    expect(saved!.hourReminderSentAt).toBeInstanceOf(Date);
  });

  it('never reminds a cancelled visit', async () => {
    const cancelled = await makeAppointment(new Date(now.getTime() + 18 * 3600_000), 'cancelled');
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    const mail = collector();
    await runDueReminders({ now, provider: mail.provider });
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const saved = await Appointment.findById(cancelled._id).lean();
    expect(saved!.reminderSentAt).toBeUndefined();
  });

  it('marks nothing as sent when email is not configured, so the reminders go out once it is', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const visit = await makeAppointment(new Date(now.getTime() + 5 * 3600_000));
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    const run = await runDueReminders({ now, provider: { channel: 'email', isConfigured: () => false, send: async () => { throw new Error('must not send'); } } });
    expect(run.skippedReason).toBe('email_not_configured');
    expect(run.sent).toBe(0);
    expect(run.due).toBeGreaterThanOrEqual(1);
    const saved = await Appointment.findById(visit._id).lean();
    expect(saved!.reminderSentAt).toBeUndefined();
  });
});
