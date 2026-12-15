import crypto from 'node:crypto';

export const GRAPH_TIMEOUT_MS = 15_000;

/** Small fetch wrapper for Meta Graph endpoints that surfaces Meta's error message. Gives up after timeoutMs. */
export async function graphRequest(url, { method = 'GET', token, body, timeoutMs = GRAPH_TIMEOUT_MS } = {}) {
  const res = await fetch(url, {
    method,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Graph API ${res.status}`;
    const err = new Error(msg);
    err.code = data?.error?.code;
    err.subcode = data?.error?.error_subcode;
    err.userMessage = data?.error?.error_user_msg;
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Meta signs webhook payloads with X-Hub-Signature-256 = sha256=HMAC(appSecret, rawBody).
 * Instagram-login apps sign with the Instagram app secret, so several secrets may be valid.
 */
export function verifyMetaSignature(rawBody, header, secrets) {
  if (!header || !rawBody) return false;
  const [algo, sig] = header.split('=');
  if (algo !== 'sha256' || !sig) return false;
  return secrets.filter(Boolean).some((secret) => {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(sig, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}
