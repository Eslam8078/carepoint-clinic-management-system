import mongoose from 'mongoose';
import { Invoice, AuditLog } from '../clinical/clinical.models.js';
import { User } from '../users/user.model.js';
import { PaymentAttempt } from './payment.model.js';
import { env } from '../../config/env.js';
import { classifyPaymobTransaction, createPaymobIntent, isPaymobConfigured, type PaymobTransaction } from './paymob.provider.js';
import { HttpError } from '../../utils/httpError.js';

export async function startInvoicePayment(clinicId: string, invoiceId: string, patientId: string, ipAddress?: string) {
  if (!isPaymobConfigured()) throw new HttpError(503, 'Online payments are not configured');
  if (!mongoose.isValidObjectId(invoiceId)) throw new HttpError(400, 'Invalid invoice identifier');
  const invoice = await Invoice.findOne({ _id: invoiceId, clinicId, patientId }).lean();
  if (!invoice || invoice.status === 'void') throw new HttpError(404, 'Invoice not found');
  const amountCents = Math.round((invoice.total - invoice.paidAmount) * 100);
  const balance = amountCents / 100;
  if (amountCents <= 0) throw new HttpError(409, 'Invoice is already paid');
  await PaymentAttempt.updateMany({ clinicId, invoiceId, status: 'pending', createdAt: { $lte: new Date(Date.now() - 30 * 60 * 1000) } }, { $set: { status: 'expired', failureCode: 'checkout_expired' } });
  const pendingAttempt = await PaymentAttempt.findOne({ clinicId, invoiceId, status: 'pending' }).select('_id').lean();
  if (pendingAttempt) throw new HttpError(409, 'A checkout session is already active for this invoice. Please finish it or try again later.');
  const user = await User.findById(patientId).select('fullName email phone').lean();
  if (!user?.phone) throw new HttpError(400, 'Add a phone number to your profile before paying online');
  const normalizedPhone = user.phone.replace(/[\s()-]/g, '').replace(/^0/, '+20').replace(/^20/, '+20');
  if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) throw new HttpError(400, 'Your profile phone number must include a valid international country code');
  const reference = `CP-${new mongoose.Types.ObjectId().toString()}`;
  const attempt = await PaymentAttempt.create({ clinicId, invoiceId, patientId, provider: 'paymob', amount: balance, currency: 'EGP', merchantReference: reference });
  try {
    const names = user.fullName.trim().split(/\s+/);
    const intent = await createPaymobIntent({ amountCents, reference, description: `Carepoint invoice ${invoice.invoiceNumber}`, email: user.email, phone: normalizedPhone, firstName: names[0] || 'Patient', lastName: names.slice(1).join(' ') || 'Account' });
    attempt.providerIntentionId = intent.intentionId;
    attempt.providerOrderId = intent.orderId;
    await attempt.save();
    await AuditLog.create({ clinicId, actorId: patientId, action: 'payment_checkout_created', resource: 'payment_attempt', resourceId: String(attempt._id), patientId, ipAddress });
    return { paymentId: String(attempt._id), checkoutUrl: intent.checkoutUrl, amount: balance, currency: 'EGP' };
  } catch (error) {
    attempt.status = 'failed';
    attempt.failureCode = 'checkout_initialization_failed';
    await attempt.save();
    throw error;
  }
}

export async function processPaymobTransaction(transaction: PaymobTransaction) {
  if (!transaction.id || !transaction.order?.id || !Number.isSafeInteger(transaction.amount_cents)) throw new HttpError(400, 'Invalid payment callback');
  const attempt = await PaymentAttempt.findOne({ provider: 'paymob', providerOrderId: String(transaction.order.id) });
  if (!attempt) throw new HttpError(404, 'Payment attempt not found');
  if (attempt.providerTransactionId && attempt.providerTransactionId !== String(transaction.id)) throw new HttpError(409, 'Payment attempt already has a different transaction');
  if (transaction.integration_id !== Number(env.PAYMOB_INTEGRATION_ID) || transaction.currency !== attempt.currency || transaction.amount_cents !== Math.round(attempt.amount * 100)) {
    throw new HttpError(400, 'Payment callback does not match the expected transaction');
  }
  if (attempt.status === 'paid') return;
  const outcome = classifyPaymobTransaction(transaction);
  if (outcome === 'pending') return;
  if (outcome === 'failed') {
    await PaymentAttempt.updateOne(
      { _id: attempt._id, status: 'pending' },
      { $set: { status: 'failed', failureCode: 'provider_declined', providerTransactionId: String(transaction.id) } },
    );
    return;
  }
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const claimedAttempt = await PaymentAttempt.findOneAndUpdate(
        { _id: attempt._id, status: 'pending' },
        { $set: { status: 'paid', providerTransactionId: String(transaction.id), paidAt: new Date() } },
        { new: true, session },
      );
      if (!claimedAttempt) {
        const currentAttempt = await PaymentAttempt.findById(attempt._id).session(session).lean();
        if (currentAttempt?.status === 'paid') return;
        throw new HttpError(409, 'Payment attempt is no longer payable');
      }
      const invoice = await Invoice.findOneAndUpdate(
        { _id: attempt.invoiceId, clinicId: attempt.clinicId, patientId: attempt.patientId, status: { $in: ['unpaid', 'partial'] }, $expr: { $lte: [{ $add: ['$paidAmount', attempt.amount] }, '$total'] } },
        [
          { $set: { paidAmount: { $add: ['$paidAmount', attempt.amount] }, payments: { $concatArrays: ['$payments', [{ $literal: { amount: attempt.amount, method: 'card', reference: String(transaction.id), receivedBy: attempt.patientId, paidAt: new Date() } }]] } } },
          { $set: { status: { $cond: [{ $gte: ['$paidAmount', '$total'] }, 'paid', 'partial'] } } },
        ],
        { new: true, session },
      );
      if (!invoice) throw new HttpError(409, 'Invoice balance changed before payment confirmation');
      await AuditLog.create([{ clinicId: attempt.clinicId, actorId: attempt.patientId, action: 'online_payment_confirmed', resource: 'invoice', resourceId: String(invoice._id), patientId: attempt.patientId, details: { paymentAttemptId: String(attempt._id), providerTransactionId: String(transaction.id), amount: attempt.amount } }], { session });
    });
  } finally {
    await session.endSession();
  }
}
