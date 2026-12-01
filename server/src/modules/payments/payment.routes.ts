import { Router } from 'express';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { PaymentAttempt } from './payment.model.js';
import { processPaymobTransaction, startInvoicePayment } from './payment.service.js';
import { verifyPaymobHmac, type PaymobTransaction } from './paymob.provider.js';

export const paymentRouter = Router();
const webhookRouter = Router();

paymentRouter.post('/invoices/:invoiceId/checkout', authenticate, requireTenant, authorize('patient'), asyncHandler(async (req, res) => {
  const result = await startInvoicePayment(String(clinicIdOf(req)), req.params.invoiceId, req.auth!.userId, req.ip);
  res.status(201).json({ data: result });
}));

paymentRouter.get('/mine', authenticate, requireTenant, authorize('patient'), asyncHandler(async (req, res) => {
  const attempts = await PaymentAttempt.find({ clinicId: clinicIdOf(req), patientId: req.auth!.userId }).select('-providerIntentionId').sort({ createdAt: -1 }).limit(50).lean();
  res.json({ data: attempts });
}));

webhookRouter.post('/paymob', asyncHandler(async (req, res) => {
  const transaction = req.body?.obj as PaymobTransaction | undefined;
  const hmac = typeof req.query.hmac === 'string' ? req.query.hmac : typeof req.body?.hmac === 'string' ? req.body.hmac : '';
  if (!transaction || !verifyPaymobHmac(transaction, hmac)) throw new HttpError(401, 'Invalid payment callback signature');
  await processPaymobTransaction(transaction);
  res.status(200).json({ received: true });
}));

export { webhookRouter as paymentWebhookRouter };
