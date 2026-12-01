import { Schema, model } from 'mongoose';
const doctorSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  specialtyIds: [{ type: Schema.Types.ObjectId, ref: 'Specialty', required: true }],
  bio: { type: String, trim: true, maxlength: 2000 },
  consultationDurationMinutes: { type: Number, min: 10, max: 180, default: 30 },
  consultationFee: { type: Number, min: 0 },
  isAcceptingAppointments: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false });
export const Doctor = model('Doctor', doctorSchema);
