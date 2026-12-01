import { Schema, model } from 'mongoose';
const slotSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  status: { type: String, enum: ['available', 'booked', 'blocked'], default: 'available', required: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment' },
}, { timestamps: true, versionKey: false });
// A doctor cannot hold two slots at the same instant, even across clinics (prevents cross-clinic double booking).
slotSchema.index({ doctorId: 1, startAt: 1 }, { unique: true });
slotSchema.index({ clinicId: 1, doctorId: 1, startAt: 1 });
slotSchema.index({ clinicId: 1, doctorId: 1, status: 1, startAt: 1 });
export const TimeSlot = model('TimeSlot', slotSchema);
