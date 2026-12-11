import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb, stopTestDb, resetDb, createClinicFixture, type ClinicFixture } from './harness.js';
import { reminderMail, waitlistMail } from '../utils/mailCopy.js';

let A: ClinicFixture;

beforeAll(async () => {
  await startTestDb();
  await resetDb();
  A = await createClinicFixture('ML');
});
afterAll(async () => { await stopTestDb(); });

const hasArabic = (text: string) => /[\u0600-\u06FF]/.test(text);

describe('the Arabic and English text of the emails a patient receives', () => {
  it('writes both languages into the day-before reminder', () => {
    const mail = reminderMail({ patientName: 'منى', doctorName: 'Dr. Omar', clinicName: 'CarePoint Demo Clinic', when: 'Monday, December 14, 2026 at 10:30 AM', lead: 'tomorrow' });
    expect(mail.subject).toContain('تذكير بموعدك غدًا');
    expect(mail.subject).toContain('Reminder: your visit tomorrow');
    expect(mail.text).toContain('مرحبًا منى،');
    expect(mail.text).toContain('غدًا');
    expect(mail.text).toContain('Hello منى,');
    expect(mail.text).toContain('Monday, December 14, 2026 at 10:30 AM');
    // Arabic first, English after it.
    expect(mail.text.indexOf('مرحبًا')).toBeLessThan(mail.text.indexOf('Hello'));
  });

  it('says "in about an hour" in both languages for the hour-before reminder', () => {
    const mail = reminderMail({ patientName: 'Ali', doctorName: 'Dr. Omar', clinicName: 'CarePoint', when: '10:30 AM', lead: 'in about an hour' });
    expect(mail.subject).toContain('بعد ساعة');
    expect(mail.text).toContain('بعد ساعة تقريبًا');
    expect(mail.text).toContain('in about an hour');
  });

  it('writes both languages into the waitlist notice and keeps the booking link', () => {
    const mail = waitlistMail({ patientName: 'Sara', doctorName: 'Dr. Omar', clinicName: 'CarePoint Demo Clinic', date: '2026-12-14', time: '10:30 AM', link: 'https://carepoint.example/portal' });
    expect(mail.subject).toContain('2026-12-14');
    expect(hasArabic(mail.subject)).toBe(true);
    expect(mail.text).toContain('مرحبًا Sara،');
    expect(mail.text).toContain('Hello Sara,');
    expect(mail.text).toContain('https://carepoint.example/portal');
    expect(mail.text.indexOf('مرحبًا')).toBeLessThan(mail.text.indexOf('Hello'));
  });

  it('sends the reminder job through that bilingual copy', async () => {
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
      expect(hasArabic(message.subject)).toBe(true);
      expect(message.subject).toContain('Reminder');
      expect(message.text).toContain('Hello');
      expect(hasArabic(message.text)).toBe(true);
      expect(message.text).toContain(A.clinic.name);
    }
    expect(sent[0].text).toContain('غدًا');
    expect(sent[1].text).toContain('بعد ساعة تقريبًا');
  });
});
