import { Schema, model } from 'mongoose';

const notificationSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['appointment_booked', 'appointment_cancelled', 'appointment_rescheduled', 'appointment_status', 'appointment_red_flag', 'waitlist_open', 'system'], default: 'system', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 300 },
  entityType: { type: String, enum: ['appointment', 'waitlist', 'system'], default: 'system' },
  entityId: { type: Schema.Types.ObjectId },
  readAt: { type: Date },
}, { timestamps: true, versionKey: false });

notificationSchema.index({ clinicId: 1, userId: 1, createdAt: -1 });
notificationSchema.index({ clinicId: 1, userId: 1, readAt: 1, createdAt: -1 });
export const Notification = model('Notification', notificationSchema);
