import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, as, signPaymob, createClinicFixture } from './harness.js';

let app: any;
beforeAll(async () => { await startTestDb(); app = await loadApp(); });
afterAll(async () => { await stopTestDb(); });
afterEach(() => { vi.unstubAllGlobals(); });

/** A fake Paymob intention response; the real endpoint is never called from tests. */
const intention = (over: Record<string, unknown> = {}) => ({
  id: 'intent-1',
  intention_order_id: 9001,
  client_secret: 'cs_test_secret',
  ...over,
});

const fakeFetch = (handler: (url: string, init: any) => Promise<any> | any) => {
  const calls: { url: string; init: any }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  });
  return calls;
};

const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });

async function fixtureWithInvoice(tag: string) {
  const f = await createClinicFixture(tag);
  const { User } = await import('../modules/users/user.model.js');
  const { Invoice } = await import('../modules/clinical/clinical.models.js');
  const { Appointment } = await import('../modules/appointments/appointment.model.js');
  const { TimeSlot } = await import('../modules/appointments/slot.model.js');
  await User.updateOne({ _id: f.patient._id }, { $set: { phone: '+201000000001' } });
  const startAt = new Date(Date.now() - 3600_000);
  const slot = await TimeSlot.create({ clinicId: f.clinic._id, doctorId: f.doctor._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'booked' });
  const appt = await Appointment.create({ clinicId: f.clinic._id, patientId: f.patient._id, doctorId: f.doctor._id, timeSlotId: slot._id, startAt, endAt: new Date(startAt.getTime() + 1800_000), status: 'completed' });
  const invoice = await Invoice.create({ clinicId: f.clinic._id, patientId: f.patient._id, appointmentId: appt._id, invoiceNumber: `CP-${tag}-1`, items: [{ description: 'Visit', quantity: 1, unitPrice: 300 }], subtotal: 300, total: 300 });
  return { f, invoice };
}

describe('Online payment: checkout start, provider call, signed callback, invoice and audit', () => {
  it('creates the Paymob intention with the invoice balance and returns a checkout link', async () => {
    await resetDb();
    const { f, invoice } = await fixtureWithInvoice('CHK');
    const calls = fakeFetch(() => okJson(intention()));

    const res = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(f.patientToken, f.clinic._id));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ amount: 300, currency: 'EGP' });
    expect(res.body.data.checkoutUrl).toContain('https://accept.paymob.com/unifiedcheckout/?publicKey=');
    expect(res.body.data.checkoutUrl).toContain('clientSecret=cs_test_secret');

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://accept.paymob.com/v1/intention/');
    expect(calls[0]!.init.headers.Authorization).toBe('Token test_secret_key_not_real');
    const sent = JSON.parse(calls[0]!.init.body);
    expect(sent).toMatchObject({
      amount: 30000,
      currency: 'EGP',
      payment_methods: [12345],
      notification_url: 'https://api.test.invalid/api/v1/webhooks/paymob',
      redirection_url: 'https://app.test.invalid/payment/result',
    });
    expect(sent.billing_data).toMatchObject({ email: 'patient.chk@test.local', phone_number: '+201000000001', country: 'EG' });
    expect(sent.special_reference).toMatch(/^CP-[a-f\d]{24}$/);

    const { PaymentAttempt } = await import('../modules/payments/payment.model.js');
    const attempt = await PaymentAttempt.findOne({ invoiceId: invoice._id }).lean();
    expect(attempt).toMatchObject({ status: 'pending', amount: 300, providerOrderId: '9001', providerIntentionId: 'intent-1' });

    const { AuditLog } = await import('../modules/clinical/clinical.models.js');
    const audit = await AuditLog.find({ action: 'payment_checkout_created' }).lean();
    expect(audit).toHaveLength(1);
    expect(String(audit[0]!.resourceId)).toBe(String(attempt!._id));
  });

  it('refuses a second checkout while one is still open, and a patient cannot pay someone else\'s invoice', async () => {
    await resetDb();
    const { f, invoice } = await fixtureWithInvoice('DUP');
    fakeFetch(() => okJson(intention()));
    const first = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(f.patientToken, f.clinic._id));
    expect(first.status).toBe(201);
    const second = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(f.patientToken, f.clinic._id));
    expect(second.status).toBe(409);
    expect(second.body.error.message).toMatch(/checkout session is already active/i);

    const other = await createClinicFixture('OTH');
    const stranger = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(other.patientToken, other.clinic._id));
    expect(stranger.status).toBe(404);
  });

  it('marks the attempt failed when Paymob refuses to create the intention, and frees the invoice', async () => {
    await resetDb();
    const { f, invoice } = await fixtureWithInvoice('FAIL');
    fakeFetch(() => ({ ok: false, status: 500, text: async () => 'boom', json: async () => ({}) }));
    const res = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(f.patientToken, f.clinic._id));
    expect(res.status).toBe(502);

    const { PaymentAttempt } = await import('../modules/payments/payment.model.js');
    const attempt = await PaymentAttempt.findOne({ invoiceId: invoice._id }).lean();
    expect(attempt).toMatchObject({ status: 'failed', failureCode: 'checkout_initialization_failed' });

    // the failed attempt no longer blocks a new checkout
    fakeFetch(() => okJson(intention({ id: 'intent-2', intention_order_id: 9002 })));
    const retry = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(f.patientToken, f.clinic._id));
    expect(retry.status).toBe(201);
  });

  it('requires a phone number on the profile before starting an online payment', async () => {
    await resetDb();
    const { f, invoice } = await fixtureWithInvoice('NOPHONE');
    const { User } = await import('../modules/users/user.model.js');
    await User.updateOne({ _id: f.patient._id }, { $unset: { phone: 1 } });
    fakeFetch(() => okJson(intention()));
    const res = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(f.patientToken, f.clinic._id));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/phone number/i);
  });

  it('settles the invoice from a signed callback for the checkout it created, with the audit trail', async () => {
    await resetDb();
    const { f, invoice } = await fixtureWithInvoice('PAY');
    fakeFetch(() => okJson(intention({ id: 'intent-3', intention_order_id: 9003 })));
    const started = await request(app).post(`/api/v1/payments/invoices/${invoice._id}/checkout`).set(as(f.patientToken, f.clinic._id));
    expect(started.status).toBe(201);

    const tx = {
      id: 660011, pending: false, amount_cents: 30000, success: true, integration_id: 12345,
      order: { id: 9003 }, currency: 'EGP', error_occured: false, is_voided: false, is_refunded: false,
      created_at: '2026-12-10T20:00:00.000000', has_parent_transaction: false, is_3d_secure: true,
      is_auth: false, is_capture: false, is_standalone_payment: true, owner: 77,
      source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    };
    const webhook = await request(app).post(`/api/v1/webhooks/paymob?hmac=${signPaymob(tx)}`).send({ type: 'TRANSACTION', obj: tx });
    expect(webhook.status).toBe(200);

    const { Invoice, AuditLog } = await import('../modules/clinical/clinical.models.js');
    const { PaymentAttempt } = await import('../modules/payments/payment.model.js');
    const paid = await Invoice.findById(invoice._id).lean();
    expect(paid).toMatchObject({ paidAmount: 300, status: 'paid' });
    expect(paid!.payments).toHaveLength(1);
    expect(paid!.payments[0]).toMatchObject({ amount: 300, method: 'card', reference: '660011' });

    const attempt = await PaymentAttempt.findOne({ invoiceId: invoice._id }).lean();
    expect(attempt).toMatchObject({ status: 'paid', providerTransactionId: '660011' });

    const confirmAudit = await AuditLog.findOne({ action: 'online_payment_confirmed' }).lean();
    expect(confirmAudit).toBeTruthy();
    expect(confirmAudit!.details).toMatchObject({ providerTransactionId: '660011', amount: 300 });

    // replaying the same callback changes nothing
    const replay = await request(app).post(`/api/v1/webhooks/paymob?hmac=${signPaymob(tx)}`).send({ type: 'TRANSACTION', obj: tx });
    expect(replay.status).toBe(200);
    const again = await Invoice.findById(invoice._id).lean();
    expect(again!.paidAmount).toBe(300);
    expect(again!.payments).toHaveLength(1);
  });
});
