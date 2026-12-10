import { Schema, model } from 'mongoose';

/**
 * A patient's request for a day that is already full: when a visit on that day is
 * cancelled, everyone waiting on it hears about the freed time.
 */
const waitlistEntrySchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  /** Clinic-local calendar day, `YYYY-MM-DD`. */
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  status: { type: String, enum: ['waiting', 'notified', 'booked', 'left'], default: 'waiting', required: true },
  notifiedAt: { type: Date },
  noticeCount: { type: Number, default: 0 },
  bookedAppointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment' },
}, { timestamps: true, versionKey: false });

/** One active place per patient per doctor per day; history rows keep their own identity. */
waitlistEntrySchema.index(
  { clinicId: 1, doctorId: 1, patientId: 1, date: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['waiting', 'notified'] } } },
);
waitlistEntrySchema.index({ clinicId: 1, doctorId: 1, date: 1, status: 1 });
export const WaitlistEntry = model('WaitlistEntry', waitlistEntrySchema);
