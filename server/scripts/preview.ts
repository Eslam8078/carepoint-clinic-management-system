/**
 * Local preview stack for browser E2E runs: an in-memory MongoDB replica set, a seeded clinic
 * with an admin, a doctor (with future slots) and a patient, and the real API on port 4000.
 * Never touches real data and never runs in production.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'carepoint-test-secret-with-at-least-thirty-two-characters';
process.env.CRON_SECRET = 'carepoint-test-cron-secret-0123456789';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.MAIL_FROM = 'Carepoint <no-reply@carepoint.example>';

const { startTestDb, loadApp, createClinicFixture, TEST_PASSWORD } = await import('../src/test/harness.js');
const { seedClinical } = await import('../src/test/seed-clinical.js');
const { DoctorSchedule } = await import('../src/modules/schedules/schedule.model.js');
const { TimeSlot } = await import('../src/modules/appointments/slot.model.js');
const { localParts, zonedWallTimeToUtc } = await import('../src/utils/timezone.js');

await startTestDb();
const app = await loadApp();
const f = await createClinicFixture('PR');
await seedClinical(f, 'preview');

const tz = f.clinic.timezone;
for (let dayOffset = 0; dayOffset <= 3; dayOffset++) {
  const day = new Date(Date.now() + dayOffset * 86400000);
  const p = localParts(day, tz);
  await DoctorSchedule.updateOne({ clinicId: f.clinic._id, doctorId: f.doctor._id, dayOfWeek: p.weekday },
    { $setOnInsert: { startTime: '09:00', endTime: '12:00', slotDurationMinutes: 30, isActive: true } }, { upsert: true });
  for (let half = 0; half < 6; half++) {
    const startAt = zonedWallTimeToUtc(p.year, p.month, p.day, 9 + Math.floor(half / 2), (half % 2) * 30, tz);
    if (!startAt || startAt.getTime() < Date.now()) continue;
    await TimeSlot.updateOne({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt },
      { $setOnInsert: { clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800000), status: 'available' } }, { upsert: true });
  }
}

// A visit the doctor can see with the patient's pre-visit answers, so the doctor journey has real data.
{
  const { Appointment } = await import('../src/modules/appointments/appointment.model.js');
  const { IntakeQuestion } = await import('../src/modules/intake/intake.model.js');
  const q1 = await IntakeQuestion.create({ clinicId: f.clinic._id, specialtyId: f.specialty._id, text: 'Any chest pain?', textAr: 'فيه ألم في الصدر؟', type: 'single', options: ['No', 'Yes'], optionsAr: ['لا', 'أيوه'], redFlagOptions: ['Yes'], required: true });
  const slot2 = await TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt: new Date(), endAt: new Date(Date.now() + 1800000), status: 'booked' });
  await Appointment.create({
    clinicId: f.clinic._id, patientId: f.patient._id, doctorId: f.doctor._id, timeSlotId: slot2._id,
    startAt: new Date(), endAt: new Date(Date.now() + 1800000), status: 'checked_in', reason: 'Follow-up',
    intakeAnswers: [{ questionId: q1._id, question: 'Any chest pain?', answers: ['Yes'] }],
    intakeSummary: 'Any chest pain? Yes', redFlags: [{ questionId: q1._id, answer: 'Yes' }],
  });
}

// A second completed visit with no invoice yet, so the admin invoice flow has something to bill.
{
  const { Appointment } = await import('../src/modules/appointments/appointment.model.js');
  const startAt = new Date(Date.now() - 6 * 3600000);
  const slot3 = await TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800000), status: 'booked' });
  await Appointment.create({ clinicId: f.clinic._id, patientId: f.patient._id, doctorId: f.doctor._id, timeSlotId: slot3._id, startAt, endAt: new Date(startAt.getTime() + 1800000), status: 'completed', reason: 'New complaint' });
}

// The preview leaves invoices to the admin flow, so no completed visit starts out billed.
{
  const { Invoice } = await import('../src/modules/clinical/clinical.models.js');
  await Invoice.deleteMany({ clinicId: f.clinic._id });
}

app.listen(4000, () => {
  console.info(JSON.stringify({
    ready: true,
    clinicId: String(f.clinic._id),
    admin: f.admin.email, doctor: f.doctorUser.email, patient: f.patient.email, password: TEST_PASSWORD,
  }));
});
