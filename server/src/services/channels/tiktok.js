import crypto from 'node:crypto';
import { config } from '../../config.js';
import { Business } from '../../models/index.js';
import { HttpError } from '../../utils/http.js';
import { moduleLogger } from '../../logger.js';

const log = moduleLogger('tiktok');

/*
  TikTok Business Messaging API (DMs to a TikTok Business account).
  - A seller connects by logging in to TikTok (OAuth); we keep their tokens encrypted.
  - Access tokens last about a day; we refresh them with the refresh token before each send.
  - Customers must message first; replies are allowed for 48 hours after their last message.
  - Inbound DMs arrive on POST /webhooks/tiktok, signed with the app secret.
  Endpoints follow TikTok's API for Business v1.3 (the shapes Chatwoot's integration uses).
*/

const AUTHORIZE_URL = 'https://www.tiktok.com/v2/auth/authorize';
export const TIKTOK_SCOPES = [
  'user.info.basic',
  'user.info.username',
  'user.info.profile',
  'user.account.type',
  'message.list.read',
  'message.list.send',
  'message.list.manage',
];
export const TIKTOK_SECRET_SELECT = '+channels.tiktok.accessToken +channels.tiktok.refreshToken';

const apiBase = () => `https://business-api.tiktok.com/open_api/${config.tiktok.apiVersion}`;
export const tiktokRedirectUri = () => `${config.publicUrl}/oauth/tiktok/callback`;
export const tiktokWebhookUrl = () => `${config.publicUrl}/webhooks/tiktok`;

export function tiktokClientConfig() {
  return { ready: Boolean(config.tiktok.appId && config.tiktok.appSecret) };
}

function requireTikTokApp() {
  if (!config.tiktok.appId || !config.tiktok.appSecret)
    throw new HttpError(503, "Closer's TikTok app isn't set up yet (TIKTOK_APP_ID / TIKTOK_APP_SECRET).");
}

/**
 * TikTok's API for Business answers HTTP 200 with { code, message, data }; code 0 means success.
 */
export async function tiktokRequest(path, { method = 'GET', token, body, query, timeoutMs = 15_000 } = {}) {
  const url = new URL(`${apiBase()}${path}`);
  for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: 'application/json',
      ...(token ? { 'Access-Token': token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || (json.code !== undefined && json.code !== 0)) {
    const err = new Error(json.message || `TikTok API ${res.status}`);
    err.code = json.code;
    err.status = res.status;
    throw err;
  }
  return json.data || {};
}

/* ---------- Login (OAuth) ---------- */

/** `state` carries who started the login, signed so the callback (which has no session) can trust it. */
export function signTikTokState({ businessId, userId }, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ b: String(businessId), u: userId, exp: now + 15 * 60_000 })).toString(
    'base64url'
  );
  const sig = crypto.createHmac('sha256', config.tiktok.appSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function readTikTokState(state, now = Date.now()) {
  const [payload, sig] = String(state || '').split('.');
  if (!payload || !sig) throw new HttpError(400, 'The TikTok login link is invalid. Please try connecting again.');
  const expected = crypto.createHmac('sha256', config.tiktok.appSecret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b))
    throw new HttpError(400, 'The TikTok login link is invalid. Please try connecting again.');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (now > data.exp) throw new HttpError(400, 'The TikTok login took too long. Please try connecting again.');
  return { businessId: data.b, userId: data.u };
}

export function tiktokAuthorizeUrl({ businessId, userId }) {
  requireTikTokApp();
  const q = new URLSearchParams({
    client_key: config.tiktok.appId,
    response_type: 'code',
    scope: TIKTOK_SCOPES.join(','),
    redirect_uri: tiktokRedirectUri(),
    state: signTikTokState({ businessId, userId }),
  });
  return `${AUTHORIZE_URL}?${q}`;
}

function applyTokens(tt, data, now = Date.now()) {
  tt.accessToken = data.access_token;
  if (data.refresh_token) tt.refreshToken = data.refresh_token;
  tt.expiresAt = new Date(now + (Number(data.expires_in) || 86400) * 1000);
  if (data.refresh_token_expires_in) tt.refreshExpiresAt = new Date(now + Number(data.refresh_token_expires_in) * 1000);
}

export async function exchangeTikTokCode(code) {
  if (!code) throw new HttpError(400, 'TikTok did not send a login code. Please try connecting again.');
  try {
    return await tiktokRequest('/tt_user/oauth2/token/', {
      method: 'POST',
      body: {
        client_id: config.tiktok.appId,
        client_secret: config.tiktok.appSecret,
        grant_type: 'authorization_code',
        auth_code: code,
        redirect_uri: tiktokRedirectUri(),
      },
    });
  } catch (err) {
    throw new HttpError(400, `TikTok login failed: ${err.message}`);
  }
}

/** Display name and username of the connected business account. Best effort. */
export async function getTikTokBusinessProfile({ accessToken, businessId }) {
  try {
    const d = await tiktokRequest('/business/get/', {
      token: accessToken,
      query: { business_id: businessId, fields: JSON.stringify(['username', 'display_name', 'profile_image']) },
    });
    return { username: d.username, displayName: d.display_name };
  } catch {
    return {};
  }
}

/** Point TikTok's DM webhook at this server (one callback per app). Needs a public HTTPS address. */
export async function ensureTikTokWebhook() {
  if (!tiktokWebhookUrl().startsWith('https://')) return { skipped: true };
  await tiktokRequest('/business/webhook/update/', {
    method: 'POST',
    body: {
      app_id: config.tiktok.appId,
      secret: config.tiktok.appSecret,
      event_type: 'DIRECT_MESSAGE',
      callback_url: tiktokWebhookUrl(),
    },
  });
  return { ok: true };
}

/** Finish the login: swap the code for tokens and save the account on the business that started it. */
export async function connectTikTok({ state, code }) {
  requireTikTokApp();
  const { businessId, userId } = readTikTokState(state);
  const business = await Business.findById(businessId).select(TIKTOK_SECRET_SELECT);
  if (!business) throw new HttpError(404, 'Business not found');
  if (business.ownerId !== userId) throw new HttpError(403, 'Only the owner can connect channels');

  const data = await exchangeTikTokCode(code);
  const accountId = data.open_id;
  if (!accountId) throw new HttpError(400, 'TikTok did not say which account you logged in with. Please try again.');
  const other = await Business.exists({
    _id: { $ne: business._id },
    'channels.tiktok.businessId': accountId,
    'channels.tiktok.accessToken': { $exists: true },
  });
  if (other) throw new HttpError(409, 'This TikTok account is already connected to another business on Closer.');

  const tt = business.channels.tiktok;
  applyTokens(tt, data);
  const profile = await getTikTokBusinessProfile({ accessToken: data.access_token, businessId: accountId });
  Object.assign(tt, { businessId: accountId, ...profile, status: 'connected', enabled: true, connectedAt: new Date() });
  await business.save();

  ensureTikTokWebhook().catch((err) => log.error({ err }, 'webhook registration failed'));
  return business;
}

/**
 * A working access token for sending, refreshing it when it's within 5 minutes of expiring.
 * `business` must be loaded with TIKTOK_SECRET_SELECT. Saves the business when tokens change.
 */
export async function tiktokAccessToken(business, now = Date.now()) {
  const tt = business.channels.tiktok;
  if (!tt?.accessToken) throw new Error('TikTok is not connected for this business');
  if (tt.expiresAt && tt.expiresAt.getTime() - now > 5 * 60_000) return tt.accessToken;
  if (!tt.refreshToken || (tt.refreshExpiresAt && tt.refreshExpiresAt.getTime() <= now)) {
    tt.status = 'needs_reauth';
    await business.save();
    throw new Error('The TikTok login has expired. Reconnect TikTok in Settings.');
  }
  try {
    const data = await tiktokRequest('/tt_user/oauth2/refresh_token/', {
      method: 'POST',
      body: {
        client_id: config.tiktok.appId,
        client_secret: config.tiktok.appSecret,
        grant_type: 'refresh_token',
        refresh_token: tt.refreshToken,
      },
    });
    applyTokens(tt, data, now);
    tt.status = 'connected';
    await business.save();
    return tt.accessToken;
  } catch (err) {
    tt.status = 'needs_reauth';
    await business.save();
    throw new Error(`The TikTok login has expired (${err.message}). Reconnect TikTok in Settings.`, { cause: err });
  }
}

/** Reply in a TikTok conversation. TikTok addresses replies to the conversation, not the user. */
export async function sendTikTokText({ accessToken, businessId, conversationId, text }) {
  const data = await tiktokRequest('/business/message/send/', {
    method: 'POST',
    token: accessToken,
    body: {
      business_id: businessId,
      recipient_type: 'CONVERSATION',
      recipient: conversationId,
      message_type: 'TEXT',
      text: { body: text },
    },
  });
  return { externalId: data?.message?.message_id };
}

export async function disconnectTikTok(businessId) {
  const business = await Business.findById(businessId);
  business.channels.tiktok = { enabled: false };
  await business.save();
  return business;
}

/* ---------- Webhook ---------- */

/**
 * TikTok signs webhooks with `Tiktok-Signature: t=<unix seconds>,s=<hex>`, where
 * s = HMAC-SHA256(appSecret, `${t}.${rawBody}`). Old timestamps are refused (replays).
 */
export function verifyTikTokSignature(
  rawBody,
  header,
  secret,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300
) {
  if (!header || !rawBody || !secret) return false;
  const parts = Object.fromEntries(
    String(header)
      .split(',')
      .map((p) => p.trim().split('='))
      .filter(([k, v]) => k && v)
  );
  const t = Number(parts.t);
  if (!t || !parts.s || Math.abs(nowSeconds - t) > toleranceSeconds) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(parts.s, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Normalise a DM event. Returns null for events we don't act on (read receipts etc.).
 * `inbound`: a customer wrote to the business. `echo`: the business wrote (from the TikTok app,
 * or our own send coming back).
 */
export function parseTikTokWebhook(body) {
  if (!['im_receive_msg', 'im_send_msg'].includes(body?.event)) return null;
  let content = body.content;
  if (typeof content === 'string') {
    try {
      content = JSON.parse(content);
    } catch {
      return null;
    }
  }
  if (!content?.conversation_id) return null;
  const businessId = body.user_openid;
  const kind = content.to_user?.id === businessId ? 'inbound' : 'echo';
  const type = content.type || 'text';
  const text =
    type === 'text'
      ? content.text?.body || ''
      : type === 'share_post'
        ? content.share_post?.embed_url || '[shared post]'
        : `[${type}]`;
  return {
    kind,
    businessId,
    externalUserId: kind === 'inbound' ? content.from_user?.id : content.to_user?.id,
    name: kind === 'inbound' ? content.from : undefined,
    threadId: content.conversation_id,
    externalId: content.message_id,
    timestamp: content.timestamp ? new Date(Number(content.timestamp)) : new Date(),
    type: type === 'text' || type === 'share_post' ? 'text' : type,
    text,
  };
}
