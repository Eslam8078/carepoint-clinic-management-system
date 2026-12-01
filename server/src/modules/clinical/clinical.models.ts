import { Schema, model } from 'mongoose';

const medicalRecordSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
  diagnosis: { type: String, required: true, trim: true, maxlength: 2000 },
  symptoms: { type: String, trim: true, maxlength: 3000 },
  notes: { type: String, trim: true, maxlength: 5000 },
  allergies: [{ type: String, trim: true, maxlength: 120 }],
  vitals: {
    bloodPressure: { type: String, trim: true, maxlength: 20 },
    temperatureC: { type: Number, min: 25, max: 45 },
    heartRate: { type: Number, min: 20, max: 250 },
    weightKg: { type: Number, min: 0, max: 500 },
    heightCm: { type: Number, min: 0, max: 260 },
  },
}, { timestamps: true, versionKey: false });

const prescriptionSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  medicalRecordId: { type: Schema.Types.ObjectId, ref: 'MedicalRecord', required: true },
  items: [{
    medication: { type: String, required: true, trim: true, maxlength: 160 },
    dosage: { type: String, required: true, trim: true, maxlength: 120 },
    frequency: { type: String, required: true, trim: true, maxlength: 120 },
    duration: { type: String, required: true, trim: true, maxlength: 120 },
    instructions: { type: String, trim: true, maxlength: 500 },
  }],
  notes: { type: String, trim: true, maxlength: 2000 },
  status: { type: String, enum: ['active', 'completed', 'cancelled'], default: 'active' },
}, { timestamps: true, versionKey: false });

const invoiceSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
  invoiceNumber: { type: String, required: true },
  items: [{ description: { type: String, required: true, trim: true }, quantity: { type: Number, min: 1, required: true }, unitPrice: { type: Number, min: 0, required: true, validate: { validator: (value: number) => Number.isFinite(value) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, message: 'Unit price must have at most two decimal places' } } }],
  subtotal: { type: Number, min: 0, required: true, validate: { validator: (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, message: 'Subtotal must have at most two decimal places' } },
  discount: { type: Number, min: 0, default: 0, validate: { validator: (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, message: 'Discount must have at most two decimal places' } },
  total: { type: Number, min: 0, required: true, validate: { validator: (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, message: 'Total must have at most two decimal places' } },
  paidAmount: { type: Number, min: 0, default: 0, validate: { validator: (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, message: 'Paid amount must have at most two decimal places' } },
  status: { type: String, enum: ['unpaid', 'partial', 'paid', 'void'], default: 'unpaid' },
  payments: [{ amount: { type: Number, min: 0, required: true, validate: { validator: (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, message: 'Payment amount must have at most two decimal places' } }, method: { type: String, enum: ['cash', 'card', 'bank_transfer'], required: true }, reference: { type: String, trim: true }, receivedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }, paidAt: { type: Date, default: Date.now } }],
}, { timestamps: true, versionKey: false });

invoiceSchema.index({ clinicId: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ clinicId: 1, patientId: 1, createdAt: -1 });

const labOrderSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  medicalRecordId: { type: Schema.Types.ObjectId, ref: 'MedicalRecord', required: true },
  tests: [{ name: { type: String, required: true, trim: true, maxlength: 160 }, instructions: { type: String, trim: true, maxlength: 500 } }],
  status: { type: String, enum: ['requested', 'sample_collected', 'processing', 'completed', 'cancelled'], default: 'requested' },
  resultSummary: { type: String, trim: true, maxlength: 3000 },
  resultFileUrl: { type: String, trim: true, maxlength: 1000 },
  completedAt: Date,
}, { timestamps: true, versionKey: false });

const auditLogSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', index: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  action: { type: String, required: true, maxlength: 100 },
  resource: { type: String, required: true, maxlength: 100 },
  resourceId: { type: String, required: true, maxlength: 100 },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  details: { type: Schema.Types.Mixed },
  ipAddress: { type: String, maxlength: 80 },
}, { timestamps: true, versionKey: false });
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ clinicId: 1, createdAt: -1 });

export const MedicalRecord = model('MedicalRecord', medicalRecordSchema);
export const Prescription = model('Prescription', prescriptionSchema);
export const Invoice = model('Invoice', invoiceSchema);
export const LabOrder = model('LabOrder', labOrderSchema);
export const AuditLog = model('AuditLog', auditLogSchema);

const doctorReviewSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, trim: true, maxlength: 1200 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  moderatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  moderatedAt: Date,
}, { timestamps: true, versionKey: false });
doctorReviewSchema.index({ clinicId: 1, doctorId: 1, status: 1, createdAt: -1 });
export const DoctorReview = model('DoctorReview', doctorReviewSchema);
