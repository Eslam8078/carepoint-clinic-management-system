import { Schema, model, type InferSchemaType } from 'mongoose';

const userSchema = new Schema({
  fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  phone: { type: String, trim: true, maxlength: 30 },
  role: { type: String, enum: ['admin', 'doctor', 'patient'], default: 'patient', required: true },
  isActive: { type: Boolean, default: true },
  // Platform-level operator. Distinct from clinic administrators; has no implicit clinical access.
  isPlatformAdmin: { type: Boolean, default: false },
  tokenVersion: { type: Number, default: 0, min: 0 },
  preferredLanguage: { type: String, enum: ['ar', 'en'], default: 'en' },
}, { timestamps: true, versionKey: false });

export type UserDocument = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema);
