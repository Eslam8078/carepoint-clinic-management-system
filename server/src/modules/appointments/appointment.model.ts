import { Schema, model } from 'mongoose';
const appointmentSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  timeSlotId: { type: Schema.Types.ObjectId, ref: 'TimeSlot', required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  reason: { type: String, trim: true, maxlength: 500 },
  status: { type: String, enum: ['confirmed', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show'], default: 'confirmed', required: true },
  intakeAnswers: [{ _id: false, questionId: { type: Schema.Types.ObjectId, ref: 'IntakeQuestion' }, question: { type: String, maxlength: 300 }, answers: [{ type: String, maxlength: 120 }] }],
  intakeSummary: { type: String, maxlength: 1500 },
  redFlags: [{ _id: false, question: { type: String, maxlength: 300 }, answer: { type: String, maxlength: 120 } }],
  reminderSentAt: Date,
  hourReminderSentAt: Date,
  reminderChannel: { type: String, enum: ['email'] },
  cancelledAt: Date,
  cancellationReason: { type: String, trim: true, maxlength: 500 },
}, { timestamps: true, versionKey: false });
appointmentSchema.index({ clinicId: 1, patientId: 1, startAt: -1 });
appointmentSchema.index({ clinicId: 1, doctorId: 1, startAt: 1, status: 1 });
export const Appointment = model('Appointment', appointmentSchema);
