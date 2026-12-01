import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { classifyPaymobTransaction, verifyPaymobHmac, type PaymobTransaction } from './paymob.provider.js';

const secret = process.env.PAYMOB_HMAC_SECRET || 'carepoint-test-hmac-secret';
const transaction: PaymobTransaction = {
  id: 982341,
  pending: false,
  amount_cents: 125000,
  success: true,
  integration_id: 12345,
  order: { id: 7654321 },
  currency: 'EGP',
  error_occured: false,
  is_voided: false,
  is_refunded: false,
  created_at: '2026-11-02T20:00:00.000Z',
  has_parent_transaction: false,
  is_3d_secure: true,
  is_auth: false,
  is_capture: false,
  is_standalone_payment: true,
  owner: 123,
  source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
};

const fields = [
  'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success',
];

function signature(payload: PaymobTransaction) {
  const read = (path: string) => path.split('.').reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, payload as unknown as Record<string, unknown>);
  const message = fields.map((field) => {
    const value = read(field);
    return typeof value === 'boolean' ? String(value) : value == null ? '' : String(value);
  }).join('');
  return createHmac('sha512', secret).update(message).digest('hex');
}

describe('Paymob webhook signature verification', () => {
  it('accepts a valid HMAC signature', () => {
    expect(verifyPaymobHmac(transaction, signature(transaction), secret)).toBe(true);
  });

  it('rejects a modified transaction', () => {
    const changed = { ...transaction, amount_cents: 1 };
    expect(verifyPaymobHmac(changed, signature(transaction), secret)).toBe(false);
  });

  it('rejects a changed order, integration or currency', () => {
    expect(verifyPaymobHmac({ ...transaction, order: { id: 7 } }, signature(transaction), secret)).toBe(false);
    expect(verifyPaymobHmac({ ...transaction, integration_id: 1 }, signature(transaction), secret)).toBe(false);
    expect(verifyPaymobHmac({ ...transaction, currency: 'USD' }, signature(transaction), secret)).toBe(false);
  });

  it('rejects malformed signatures', () => {
    expect(verifyPaymobHmac(transaction, 'not-a-signature', secret)).toBe(false);
    expect(verifyPaymobHmac(transaction, 'a'.repeat(127), secret)).toBe(false);
  });
});


describe('Paymob transaction state classification', () => {
  it('keeps pending transactions pending instead of treating them as failures', () => {
    expect(classifyPaymobTransaction({ ...transaction, pending: true, success: false })).toBe('pending');
  });

  it('recognizes an explicitly successful final transaction', () => {
    expect(classifyPaymobTransaction(transaction)).toBe('succeeded');
  });

  it('recognizes an explicit unsuccessful final transaction', () => {
    expect(classifyPaymobTransaction({ ...transaction, pending: false, success: false })).toBe('failed');
  });

  it('does not accept ambiguous transaction state', () => {
    expect(() => classifyPaymobTransaction({ ...transaction, pending: undefined })).toThrow('invalid transaction state');
    expect(() => classifyPaymobTransaction({ ...transaction, success: undefined })).toThrow('invalid transaction state');
  });

  it('treats a voided or errored final transaction as failed even if success is true', () => {
    expect(classifyPaymobTransaction({ ...transaction, is_voided: true })).toBe('failed');
    expect(classifyPaymobTransaction({ ...transaction, error_occured: true })).toBe('failed');
  });
});
