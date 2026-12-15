/** Every secret field on Business (they're `select: false`, so ask for them explicitly). */
export const SECRET_SELECT =
  '+channels.whatsapp.accessToken +channels.instagram.accessToken +channels.messenger.accessToken +channels.tiktok.accessToken +channels.tiktok.refreshToken +paystack.secretKey +meta.userToken';

/**
 * The business as the app sees it: every secret replaced by a has… flag.
 * `withSecrets` is the same business loaded with SECRET_SELECT (defaults to `b`).
 */
export function serializeBusiness(b, withSecrets) {
  const o = b.toObject();
  const s = withSecrets || b;
  const ch = (o.channels ||= {});
  for (const key of ['whatsapp', 'instagram', 'messenger', 'tiktok']) {
    ch[key] ||= {};
    ch[key].hasToken = Boolean(s.channels?.[key]?.accessToken);
    delete ch[key].accessToken;
  }
  delete ch.whatsapp.pin;
  delete ch.tiktok.refreshToken;
  // Numbers connected by hand (before Embedded Signup) count as connected.
  if (ch.whatsapp.hasToken && (!ch.whatsapp.status || ch.whatsapp.status === 'disconnected'))
    ch.whatsapp.status = 'connected';
  o.meta = { hasFacebookLogin: Boolean(s.meta?.userToken) };
  o.paystack = { callbackUrl: o.paystack?.callbackUrl, hasKey: Boolean(s.paystack?.secretKey) };
  o.bankTransfer = {
    bankName: o.bankTransfer?.bankName || '',
    accountName: o.bankTransfer?.accountName || '',
    accountNumber: o.bankTransfer?.accountNumber || '',
  };
  return o;
}
