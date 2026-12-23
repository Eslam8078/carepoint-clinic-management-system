import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb, stopTestDb, resetDb, createClinicFixture, type ClinicFixture } from './harness.js';

let A: ClinicFixture;

beforeAll(async () => {
  await startTestDb();
  await resetDb();
  A = await createClinicFixture('ML');
});
afterAll(async () => { await stopTestDb(); });

const hasArabic = (text: string) => /[\u0600-\u06FF]/.test(text);

describe('the reminder email text', () => {
  it('is English only, with the clinic, the doctor and the visit time', async () => {
    const { Appointment } = await import('../modules/appointments/appointment.model.js');
    const { TimeSlot } = await import('../modules/appointments/slot.model.js');
    const { runDueReminders } = await import('../modules/reminders/reminder.service.js');
    const startAt = new Date(Date.now() + 30 * 60_000);
    const slot = await TimeSlot.create({ clinicId: A.clinic._id, doctorId: A.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'booked' });
    await Appointment.create({ clinicId: A.clinic._id, patientId: A.patient._id, doctorId: A.doctor._id, timeSlotId: slot._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'confirmed' });

    const sent: any[] = [];
    const run = await runDueReminders({ provider: { channel: 'email', isConfigured: () => true, send: async (message) => { sent.push(message); } } });
    // The visit is inside both windows, so the day-before and the hour-before mail both go out.
    expect(run.dayBefore.sent).toBe(1);
    expect(run.hourBefore.sent).toBe(1);
    expect(sent).toHaveLength(2);

    for (const message of sent) {
      expect(message.to).toBe(A.patient.email);
      expect(hasArabic(message.subject)).toBe(false);
      expect(hasArabic(message.text)).toBe(false);
      expect(message.subject).toContain(A.clinic.name);
      expect(message.text).toContain('Hello');
      expect(message.text).toContain(A.clinic.name);
      expect(message.text).toContain('(clinic time)');
    }
    // A visit a few hours ahead is still today's visit, so the day-before mail must not call it tomorrow.
    // Compute the expected word the same way a reader would: by comparing the clinic's calendar days.
    const clinicDay = (value: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: A.clinic.timezone }).format(value);
    const expectedWord = clinicDay(startAt) === clinicDay(new Date()) ? 'today' : 'tomorrow';
    const dayBeforeMail = sent.find(message => /is (today|tomorrow)/.test(message.subject));
    const hourBeforeMail = sent.find(message => /in about an hour/.test(message.subject));
    expect(dayBeforeMail).toBeTruthy();
    expect(hourBeforeMail).toBeTruthy();
    expect(dayBeforeMail!.subject).toContain(`is ${expectedWord}`);
    expect(dayBeforeMail!.text).toContain(expectedWord);
    expect(hourBeforeMail!.text).toContain('in about an hour');
  });
});
