import crypto from 'node:crypto';
import { config } from '../config.js';
import { toMinor } from '../utils/money.js';

const API = 'https://api.paystack.co';

async function paystack(path, secretKey, { method = 'GET', body, timeoutMs = 15_000 } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status === false) throw new Error(data.message || `Paystack ${res.status}`);
  return data.data;
}

export function newReference() {
  return `CLS-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`.toUpperCase();
}

/** Paystack needs an email; chat customers often have none, so use a stable placeholder. */
export function customerEmail(customer) {
  const domain = process.env.PAYSTACK_FALLBACK_EMAIL_DOMAIN || 'customers.closer.app';
  return customer.email || `c${customer._id}@${domain}`;
}

/**
 * Create a hosted payment page for an order.
 * Without a Paystack key (and only when the simulator is on) returns a local fake link so the flow can be tested.
 */
export async function initializePayment({
  secretKey,
  email,
  amount,
  currency = 'NGN',
  reference,
  callbackUrl,
  metadata,
}) {
  if (!secretKey) {
    if (!config.enableSimulator) throw new Error('Paystack is not configured for this business');
    return { url: `${config.publicUrl}/api/dev/pay/${reference}`, reference, simulated: true };
  }
  const data = await paystack('/transaction/initialize', secretKey, {
    method: 'POST',
    body: { email, amount: toMinor(amount), currency, reference, callback_url: callbackUrl, metadata },
  });
  return { url: data.authorization_url, reference: data.reference };
}

export async function verifyTransaction({ secretKey, reference }) {
  return paystack(`/transaction/verify/${encodeURIComponent(reference)}`, secretKey);
}

/** x-paystack-signature = HMAC-SHA512(secretKey, rawBody) */
export function verifyPaystackSignature(rawBody, signature, secretKey) {
  if (!rawBody || !signature || !secretKey) return false;
  const expected = crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signature, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
