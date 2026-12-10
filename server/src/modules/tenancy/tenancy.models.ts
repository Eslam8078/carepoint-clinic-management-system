import { Schema, model } from 'mongoose';
import { isValidTimeZone } from '../../utils/timezone.js';

const clinicSchema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/ },
  timezone: { type: String, required: true, default: 'Africa/Cairo', validate: { validator: isValidTimeZone, message: 'timezone must be a valid IANA identifier' } },
  status: { type: String, enum: ['active', 'suspended'], default: 'active', required: true, index: true },
  phone: { type: String, trim: true, maxlength: 30 },
  email: { type: String, trim: true, lowercase: true, maxlength: 200 },
  address: { type: String, trim: true, maxlength: 300 },
  settings: {
    cancellationWindowHours: { type: Number, min: 0, max: 720, default: 0 },
    currency: { type: String, enum: ['EGP'], default: 'EGP' },
    /** Public "About the clinic" copy, written by the clinic admin in both languages. */
    aboutText: { type: String, trim: true, maxlength: 4000 },
    aboutTextAr: { type: String, trim: true, maxlength: 4000 },
  },
}, { timestamps: true, versionKey: false });

const branchSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  address: { type: String, trim: true, maxlength: 300 },
  phone: { type: String, trim: true, maxlength: 30 },
  timezone: { type: String, validate: { validator: isValidTimeZone, message: 'timezone must be a valid IANA identifier' } },
  isActive: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false });
branchSchema.index({ clinicId: 1, name: 1 }, { unique: true });

/**
 * ClinicMembership links a global user identity to one clinic with exactly one role.
 * Authorization is always evaluated against this record, never against anything the browser claims.
 */
const membershipSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  role: { type: String, enum: ['clinic_admin', 'doctor', 'patient'], required: true },
  status: { type: String, enum: ['active', 'suspended'], default: 'active', required: true },
  branchIds: [{ type: Schema.Types.ObjectId, ref: 'ClinicBranch' }],
}, { timestamps: true, versionKey: false });
membershipSchema.index({ userId: 1, clinicId: 1 }, { unique: true });
membershipSchema.index({ clinicId: 1, role: 1, status: 1 });

export const Clinic = model('Clinic', clinicSchema);
export const ClinicBranch = model('ClinicBranch', branchSchema);
export const ClinicMembership = model('ClinicMembership', membershipSchema);
export type MembershipRole = 'clinic_admin' | 'doctor' | 'patient';
