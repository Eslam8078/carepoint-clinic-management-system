import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { HttpError } from '../../utils/httpError.js';

type PaymobIntentResponse = { id?: string; intention_order_id?: number | string; client_secret?: string };
type PaymobTransaction = {
  id?: number | string;
  pending?: boolean;
  amount_cents?: number;
  success?: boolean;
  integration_id?: number;
  order?: { id?: number | string };
  currency?: string;
  error_occured?: boolean;
  is_voided?: boolean;
  is_refunded?: boolean;
  source_data?: { pan?: string; sub_type?: string; type?: string };
  created_at?: string;
  has_parent_transaction?: boolean;
  is_3d_secure?: boolean;
  is_auth?: boolean;
  is_capture?: boolean;
  is_standalone_payment?: boolean;
  owner?: number;
};

const PAYMOB_ORIGIN = 'https://accept.paymob.com';

export type PaymobOutcome = 'pending' | 'succeeded' | 'failed';

export function classifyPaymobTransaction(transaction: PaymobTransaction): PaymobOutcome {
  if (transaction.pending === true) return 'pending';
  if (transaction.pending !== false || typeof transaction.success !== 'boolean') {
    throw new HttpError(400, 'Payment callback has an invalid transaction state');
  }

  const providerRejected = transaction.success === false
    || transaction.error_occured === true
    || transaction.is_voided === true
    || transaction.is_refunded === true;

  if (providerRejected) return 'failed';
  if (transaction.success === true) return 'succeeded';
  throw new HttpError(400, 'Payment callback has an unsupported transaction state');
}

export function isPaymobConfigured() {
  return Boolean(env.PAYMOB_SECRET_KEY && env.PAYMOB_PUBLIC_KEY && env.PAYMOB_INTEGRATION_ID && env.PAYMOB_HMAC_SECRET && env.PAYMOB_NOTIFICATION_URL && env.PAYMOB_REDIRECTION_URL);
}

export async function createPaymobIntent(input: {
  amountCents: number;
  reference: string;
  description: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
}) {
  if (!isPaymobConfigured()) throw new HttpError(503, 'Online payments are not configured');
  const response = await fetch(`${PAYMOB_ORIGIN}/v1/intention/`, {
    method: 'POST',
    headers: { Authorization: `Token ${env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: input.amountCents,
      currency: 'EGP',
      payment_methods: [Number(env.PAYMOB_INTEGRATION_ID)],
      items: [{ name: input.description.slice(0, 100), amount: input.amountCents, description: input.description.slice(0, 250), quantity: 1 }],
      billing_data: {
        apartment: 'NA', building: 'NA', floor: 'NA', street: 'NA', city: 'Cairo', state: 'Cairo', country: 'EG', postal_code: 'NA',
        first_name: input.firstName.slice(0, 50) || 'Patient', last_name: input.lastName.slice(0, 50) || 'Account',
        phone_number: input.phone, email: input.email,
      },
      special_reference: input.reference,
      expiration: 1800,
      notification_url: env.PAYMOB_NOTIFICATION_URL,
      redirection_url: env.PAYMOB_REDIRECTION_URL,
      extras: { merchant_reference: input.reference },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    await response.text();
    throw new HttpError(502, 'Payment provider could not initialize checkout');
  }
  const data = await response.json() as PaymobIntentResponse;
  if (!data.id || !data.intention_order_id || !data.client_secret) throw new HttpError(502, 'Payment provider returned an invalid checkout response');
  return {
    intentionId: String(data.id),
    orderId: String(data.intention_order_id),
    checkoutUrl: `${PAYMOB_ORIGIN}/unifiedcheckout/?publicKey=${encodeURIComponent(env.PAYMOB_PUBLIC_KEY ?? '')}&clientSecret=${encodeURIComponent(data.client_secret)}`,
  };
}

const hmacFields = [
  'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success',
] as const;

function readPath(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, source);
}

export function verifyPaymobHmac(transaction: PaymobTransaction, suppliedHmac: string, secret = env.PAYMOB_HMAC_SECRET) {
  if (!secret || !/^[a-f\d]{128}$/i.test(suppliedHmac)) return false;
  const message = hmacFields.map((field) => {
    const value = readPath(transaction as unknown as Record<string, unknown>, field);
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    return value === null || value === undefined ? '' : String(value);
  }).join('');
  const expected = createHmac('sha512', secret).update(message).digest();
  const received = Buffer.from(suppliedHmac, 'hex');
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export type { PaymobTransaction };
