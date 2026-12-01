import { Schema, model } from 'mongoose';
const scheduleSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  dayOfWeek: { type: Number, min: 0, max: 6, required: true },
  startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  slotDurationMinutes: { type: Number, min: 10, max: 180, default: 30 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false });
scheduleSchema.index({ clinicId: 1, doctorId: 1, dayOfWeek: 1, isActive: 1 });
export const DoctorSchedule = model('DoctorSchedule', scheduleSchema);
