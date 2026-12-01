import { Schema, model } from 'mongoose';

const paymentAttemptSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  provider: { type: String, enum: ['paymob'], required: true },
  status: { type: String, enum: ['pending', 'paid', 'failed', 'expired'], default: 'pending', index: true },
  amount: { type: Number, required: true, min: 0.01 },
  currency: { type: String, enum: ['EGP'], default: 'EGP' },
  merchantReference: { type: String, required: true, unique: true },
  providerOrderId: { type: String, unique: true, sparse: true },
  providerIntentionId: { type: String, unique: true, sparse: true },
  providerTransactionId: { type: String, unique: true, sparse: true },
  failureCode: { type: String, maxlength: 80 },
  paidAt: Date,
}, { timestamps: true, versionKey: false });

paymentAttemptSchema.index({ invoiceId: 1, status: 1, createdAt: -1 });
// At most one pending checkout per invoice (named explicitly; an auto-named index would collide with the plain invoiceId index).
paymentAttemptSchema.index({ invoiceId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' }, name: 'one_pending_attempt_per_invoice' });
paymentAttemptSchema.index({ clinicId: 1, patientId: 1, createdAt: -1 });
export const PaymentAttempt = model('PaymentAttempt', paymentAttemptSchema);
