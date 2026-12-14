import { config } from '../../config.js';
import { Business } from '../../models/index.js';
import { HttpError } from '../../utils/http.js';
import { randomPin } from '../../utils/crypto.js';
import { graphRequest } from './graph.js';
import { sendWhatsAppTemplate } from './whatsapp.js';

/**
 * Connecting channels through Meta's own popups, then finishing setup server-to-server.
 *
 * WhatsApp (Embedded Signup v4): the business picks/creates its account and verifies its number in
 * Meta's popup. The browser gets { code, waba_id, phone_number_id }. We then:
 *   1. exchange the code for a business token (the code lives ~5 minutes),
 *   2. subscribe our app to the account's webhooks,
 *   3. register the number for Cloud API with a two-step verification PIN we generate.
 * A failure after step 1 keeps the token and marks the channel `needs_attention`, so the owner can
 * retry steps 2-3 without going through Meta's popup again.
 *
 * Messenger + Instagram (Facebook Login for Business): the owner grants Page access in Meta's
 * popup. We exchange the code for a user token, list their Pages (with any linked Instagram
 * account), and when they pick one, store its Page token and subscribe the Page to messages.
 */

const base = () => `https://graph.facebook.com/${config.meta.graphVersion}`;
const SECRETS = '+channels.whatsapp.accessToken +channels.whatsapp.pin +channels.instagram.accessToken +channels.messenger.accessToken +meta.userToken';
const PAGE_FIELDS = 'id,name,picture{url},instagram_business_account{id,username,profile_picture_url}';

export function metaClientConfig() {
  return {
    appId: config.meta.appId || null,
    graphVersion: config.meta.graphVersion,
    whatsappConfigId: config.meta.whatsappConfigId || null,
    pagesConfigId: config.meta.pagesConfigId || null,
    ready: Boolean(config.meta.appId && config.meta.appSecret),
  };
}

function requireMetaApp(configId, what) {
  if (!config.meta.appId || !config.meta.appSecret) throw new HttpError(503, "Closer's Meta app isn't set up yet (META_APP_ID / META_APP_SECRET).");
  if (!configId) throw new HttpError(503, `The Facebook Login configuration for ${what} isn't set yet.`);
}

export const loadWithSecrets = (id) => Business.findById(id).select(SECRETS);

/** Swap a Facebook Login code for an access token. */
export async function exchangeCode(code) {
  if (!code || typeof code !== 'string') throw new HttpError(400, 'Missing the code from Meta. Please try connecting again.');
  const q = new URLSearchParams({ client_id: config.meta.appId, client_secret: config.meta.appSecret, code });
  try {
    const data = await graphRequest(`${base()}/oauth/access_token?${q}`);
    return data.access_token;
  } catch (err) {
    throw new HttpError(400, `Meta didn't accept the sign-in (${err.message}). The code expires after 5 minutes, so please try again.`);
  }
}

/** Turn a long-lived user token out of a short one (no-op for system-user tokens, which don't expire). */
async function longLivedUserToken(token) {
  const q = new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: config.meta.appId, client_secret: config.meta.appSecret, fb_exchange_token: token });
  try {
    return (await graphRequest(`${base()}/oauth/access_token?${q}`)).access_token || token;
  } catch {
    return token;
  }
}

/* ---------------------------------------------------------------- WhatsApp */

const QUALITY = { GREEN: 'high', YELLOW: 'medium', RED: 'low' };
export const qualityFromRating = (r) => QUALITY[String(r || '').toUpperCase()] || 'unknown';

/** Plain-English reason for a failed setup step. */
export function whatsappStepError(step, err) {
  const code = Number(err?.code);
  if (step === 'on_app') return 'This number is still active in the WhatsApp or WhatsApp Business app on a phone.';
  if (step === 'register' && (code === 133005 || /two.step|pin/i.test(err?.message || ''))) {
    return "This number already has a two-step verification PIN. Enter it below, or turn two-step verification off in WhatsApp Manager, then try again.";
  }
  if (step === 'register' && code === 133016) return 'Meta is limiting registration attempts for this number. Wait a few hours, then try again.';
  if (step === 'register') return `Meta couldn't switch this number on for Closer: ${err?.userMessage || err?.message}`;
  if (step === 'subscribe') return `Closer couldn't start receiving this account's messages: ${err?.userMessage || err?.message}`;
  return err?.userMessage || err?.message || 'Something went wrong';
}

async function fetchPhoneNumber(token, phoneNumberId) {
  return graphRequest(`${base()}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, { token });
}

/** Steps 2-3 (subscribe + register). Saves the outcome on the business; never throws for Meta errors. */
export async function finishWhatsAppSetup(business, { pin } = {}) {
  const wa = business.channels.whatsapp;
  if (!wa.accessToken || !wa.businessAccountId || !wa.phoneNumberId) throw new HttpError(400, 'Connect WhatsApp first.');
  let step = 'subscribe';
  try {
    await graphRequest(`${base()}/${wa.businessAccountId}/subscribed_apps`, { method: 'POST', token: wa.accessToken });
    step = 'register';
    if (pin) wa.pin = String(pin);
    if (!wa.pin) wa.pin = randomPin();
    await graphRequest(`${base()}/${wa.phoneNumberId}/register`, { method: 'POST', token: wa.accessToken, body: { messaging_product: 'whatsapp', pin: wa.pin } });
    step = 'details';
    const phone = await fetchPhoneNumber(wa.accessToken, wa.phoneNumberId).catch(() => ({}));
    if (phone.display_phone_number) wa.displayPhone = phone.display_phone_number;
    if (phone.verified_name) wa.verifiedName = phone.verified_name;
    wa.quality = qualityFromRating(phone.quality_rating);
    wa.status = 'connected';
    wa.enabled = true;
    wa.lastError = undefined;
    wa.connectedAt = new Date();
  } catch (err) {
    if (step === 'register' && pin) wa.pin = undefined; // a wrong PIN shouldn't stick
    // The number is still on the consumer / Business app: the app shows how to move it.
    if (step === 'register' && /still (on|in use)|already (registered|in use|on whatsapp)|business app/i.test(`${err?.message} ${err?.userMessage}`)) step = 'on_app';
    wa.status = 'needs_attention';
    wa.enabled = false;
    wa.lastError = { step, message: whatsappStepError(step, err), at: new Date() };
  }
  await business.save();
  return business;
}

/**
 * Connect WhatsApp with credentials copied from Meta's dashboard (a shared Meta app, a system
 * user token, or a BSP that fronts the Cloud API). This skips Embedded Signup entirely, so it
 * works when Meta's popup or the business's own developer app is blocked. We verify the token
 * against Graph, then save the connection; we do not register the number (it is assumed to be
 * set up already) so we never trip over an existing two-step verification PIN.
 */
export async function connectWhatsAppManual(businessId, { phoneNumberId, businessAccountId, displayPhone, accessToken } = {}) {
  const numberId = String(phoneNumberId || '').trim();
  const wabaId = String(businessAccountId || '').trim();
  const token = String(accessToken || '').trim();
  if (!/^\d{5,30}$/.test(numberId)) throw new HttpError(400, 'Phone number ID must be the numeric ID from Meta (digits only).');
  if (!/^\d{5,30}$/.test(wabaId)) throw new HttpError(400, 'WhatsApp Business Account ID must be the numeric ID from Meta (digits only).');
  if (token.length < 20) throw new HttpError(400, 'Paste the full WhatsApp access token (a system user token works best).');

  const business = await loadWithSecrets(businessId);
  const other = await Business.exists({
    _id: { $ne: business._id },
    'channels.whatsapp.phoneNumberId': numberId,
    'channels.whatsapp.status': { $ne: 'disconnected' },
  });
  if (other) throw new HttpError(409, 'This number is already connected to another business on Closer.');

  let phone;
  try {
    phone = await fetchPhoneNumber(token, numberId);
  } catch (err) {
    throw new HttpError(
      400,
      `Meta rejected these WhatsApp credentials: ${err.userMessage || err.message}. Check the phone number ID and token belong to the same Meta app, and that the token can manage WhatsApp.`
    );
  }

  // Best-effort: subscribe the app to this account so webhooks arrive. A shared/BSP app may not
  // allow Closer to change this; the owner can still receive messages if they set the callback URL.
  await graphRequest(`${base()}/${wabaId}/subscribed_apps`, { method: 'POST', token }).catch((err) =>
    console.warn('[whatsapp] manual connect could not subscribe app:', err.userMessage || err.message)
  );

  const wa = business.channels.whatsapp;
  if (wa.phoneNumberId !== numberId) wa.pin = undefined; // new number, new PIN
  Object.assign(wa, {
    phoneNumberId: numberId,
    businessAccountId: wabaId,
    accessToken: token,
    displayPhone: phone?.display_phone_number || String(displayPhone || wa.displayPhone || '').trim() || undefined,
    verifiedName: phone?.verified_name || wa.verifiedName,
    quality: phone?.quality_rating ? qualityFromRating(phone.quality_rating) : wa.quality || 'unknown',
    status: 'connected',
    enabled: true,
    provider: 'live',
    lastError: undefined,
    connectedAt: new Date(),
  });
  await business.save();
  return business;
}

/** Called with what Embedded Signup returned to the browser. */
/** Which WhatsApp account a token was granted for (when the browser didn't get the ids). */
async function wabaFromToken(token) {
  const q = new URLSearchParams({ input_token: token, access_token: `${config.meta.appId}|${config.meta.appSecret}` });
  const info = await graphRequest(`${base()}/debug_token?${q}`).catch(() => ({}));
  const scope = (info.data?.granular_scopes || []).find((s) => s.scope === 'whatsapp_business_management');
  return scope?.target_ids?.[0];
}

export async function connectWhatsApp(businessId, { code, wabaId: givenWabaId, phoneNumberId, metaBusinessId }) {
  requireMetaApp(config.meta.whatsappConfigId, 'WhatsApp');
  const token = await exchangeCode(code);
  const wabaId = givenWabaId || (await wabaFromToken(token));
  if (!wabaId) throw new HttpError(400, "Meta didn't say which WhatsApp account was chosen. Please try again.");

  // Some flows don't report the phone number: take the account's first number.
  let numberId = phoneNumberId;
  if (!numberId) {
    const list = await graphRequest(`${base()}/${wabaId}/phone_numbers?fields=id,display_phone_number`, { token }).catch(() => ({}));
    numberId = list.data?.[0]?.id;
    if (!numberId) throw new HttpError(400, "That WhatsApp account doesn't have a phone number yet. Add one in Meta's window and try again.");
  }

  const business = await loadWithSecrets(businessId);
  const other = await Business.exists({ _id: { $ne: business._id }, 'channels.whatsapp.phoneNumberId': numberId, 'channels.whatsapp.status': { $ne: 'disconnected' } });
  if (other) throw new HttpError(409, 'This number is already connected to another business on Closer.');

  const wa = business.channels.whatsapp;
  if (wa.phoneNumberId !== numberId) wa.pin = undefined; // new number, new PIN
  Object.assign(wa, { accessToken: token, businessAccountId: wabaId, phoneNumberId: numberId, metaBusinessId, status: 'needs_attention' });
  await business.save();
  return finishWhatsAppSetup(business);
}

/** Refresh name, number and quality from Meta (for the Channels page). */
export async function refreshWhatsApp(businessId) {
  const business = await loadWithSecrets(businessId);
  const wa = business.channels.whatsapp;
  if (!wa.accessToken || !wa.phoneNumberId) return business;
  const phone = await fetchPhoneNumber(wa.accessToken, wa.phoneNumberId);
  wa.displayPhone = phone.display_phone_number || wa.displayPhone;
  wa.verifiedName = phone.verified_name || wa.verifiedName;
  wa.quality = qualityFromRating(phone.quality_rating);
  await business.save();
  return business;
}

/**
 * Send Meta's built-in `hello_world` template to the owner's own phone: proves the number can
 * send. (A free-form text isn't allowed until the recipient has messaged the business.)
 */
export async function sendWhatsAppTest(businessId, to) {
  const digits = String(to || '').replace(/\D/g, '');
  if (digits.length < 10) throw new HttpError(400, 'Enter the phone number to send the test to, with the country code (e.g. 234…).');
  const business = await loadWithSecrets(businessId);
  const wa = business.channels.whatsapp;
  if (wa.status !== 'connected' || !wa.accessToken) throw new HttpError(409, 'Finish connecting WhatsApp first.');
  try {
    await sendWhatsAppTemplate({ phoneNumberId: wa.phoneNumberId, accessToken: wa.accessToken, to: digits, name: 'hello_world', language: 'en_US' });
  } catch (err) {
    throw new HttpError(502, `Meta didn't send the test: ${err.userMessage || err.message}`);
  }
  return { ok: true };
}

export async function disconnectWhatsApp(businessId) {
  const business = await loadWithSecrets(businessId);
  const wa = business.channels.whatsapp;
  if (wa.accessToken && wa.businessAccountId) {
    await graphRequest(`${base()}/${wa.businessAccountId}/subscribed_apps`, { method: 'DELETE', token: wa.accessToken }).catch(() => null);
  }
  business.channels.whatsapp = { enabled: false, status: 'disconnected' };
  await business.save();
  return business;
}

/**
 * WhatsApp account webhooks (field `account_update`, `phone_number_quality_update`, …).
 * entry.id is the WhatsApp (Messaging) account id.
 */
export async function handleWhatsAppAccountUpdate(body) {
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field === 'messages') continue;
      const business = await Business.findOne({ 'channels.whatsapp.businessAccountId': entry.id });
      if (!business) continue;
      const wa = business.channels.whatsapp;
      const event = change.value?.event;
      if (change.field === 'account_update' && event === 'PARTNER_REMOVED') {
        business.channels.whatsapp = { enabled: false, status: 'disconnected' };
      } else if (change.field === 'account_update' && /DISABLED|BANNED|RESTRICTION|VIOLATION/.test(event || '')) {
        wa.status = 'needs_attention';
        wa.lastError = { step: 'account', message: `Meta reported a problem with this WhatsApp account (${event}). Check WhatsApp Manager.`, at: new Date() };
      } else if (change.field === 'phone_number_quality_update') {
        await refreshWhatsApp(business._id).catch((err) => console.error('[whatsapp] quality refresh failed:', err.message));
        continue;
      } else {
        continue;
      }
      await business.save();
    }
  }
}

/* ---------------------------------------------------- Messenger + Instagram */

async function fetchPages(userToken, { withTokens = false } = {}) {
  const fields = withTokens ? `${PAGE_FIELDS},access_token` : PAGE_FIELDS;
  const data = await graphRequest(`${base()}/me/accounts?fields=${encodeURIComponent(fields)}&limit=100`, { token: userToken });
  return data.data || [];
}

export const pageView = (p) => ({
  id: p.id,
  name: p.name,
  picture: p.picture?.data?.url || null,
  instagram: p.instagram_business_account
    ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username, picture: p.instagram_business_account.profile_picture_url || null }
    : null,
});

/** After Facebook Login: keep the user token (encrypted) and return the Pages they can pick from. */
export async function connectPages(businessId, { code }) {
  requireMetaApp(config.meta.pagesConfigId, 'Messenger and Instagram');
  const token = await longLivedUserToken(await exchangeCode(code));
  const business = await loadWithSecrets(businessId);
  business.meta = { userToken: token, userTokenAt: new Date() };
  await business.save();
  return listPages(businessId);
}

export async function listPages(businessId) {
  const business = await loadWithSecrets(businessId);
  if (!business.meta?.userToken) throw new HttpError(409, 'Log in with Facebook first.');
  try {
    return (await fetchPages(business.meta.userToken)).map(pageView);
  } catch (err) {
    throw new HttpError(409, `Facebook access has expired or was removed (${err.message}). Please log in with Facebook again.`);
  }
}

/** Use one Page for Messenger and/or its linked Instagram account. */
export async function selectPage(businessId, { pageId, messenger = true, instagram = true }) {
  if (!pageId) throw new HttpError(400, 'Choose a Facebook Page.');
  if (!messenger && !instagram) throw new HttpError(400, 'Choose Messenger, Instagram or both.');
  const business = await loadWithSecrets(businessId);
  if (!business.meta?.userToken) throw new HttpError(409, 'Log in with Facebook first.');
  const page = (await fetchPages(business.meta.userToken, { withTokens: true })).find((p) => p.id === String(pageId));
  if (!page?.access_token) throw new HttpError(404, "That Page isn't one you gave Closer access to. Log in with Facebook again and tick it.");
  const ig = page.instagram_business_account;
  if (instagram && !ig) throw new HttpError(400, `${page.name} has no Instagram professional account linked. Link one in Meta Business Suite, or connect Messenger only.`);

  try {
    await graphRequest(`${base()}/${page.id}/subscribed_apps`, {
      method: 'POST',
      token: page.access_token,
      body: { subscribed_fields: 'messages,messaging_postbacks,message_echoes' },
    });
  } catch (err) {
    throw new HttpError(502, `Facebook didn't let Closer receive this Page's messages: ${err.userMessage || err.message}`);
  }

  const now = new Date();
  if (messenger) business.channels.messenger = { enabled: true, pageId: page.id, pageName: page.name, accessToken: page.access_token, connectedAt: now };
  if (instagram) {
    const status = await instagramMessagingStatus(page.id, page.access_token);
    business.channels.instagram = { enabled: true, igUserId: ig.id, username: ig.username, pageId: page.id, accessToken: page.access_token, connectedVia: 'facebook', status, connectedAt: now };
  }
  await business.save();
  return business;
}

/**
 * Is "Allow access to messages" on in the Instagram app? Reading the Page's Instagram
 * conversations fails when it's off. Any other error is treated as fine (we'll learn on first send).
 */
export async function instagramMessagingStatus(pageId, pageToken) {
  try {
    await graphRequest(`${base()}/${pageId}/conversations?platform=instagram&limit=1`, { token: pageToken });
    return 'connected';
  } catch (err) {
    const blocked = Number(err.subcode) === 2534022 || /access to messages|messaging.*(disabled|not allowed)/i.test(`${err.message} ${err.userMessage}`);
    return blocked ? 'messages_blocked' : 'connected';
  }
}

/** "Check again" after the owner turns on Allow access to messages. */
export async function recheckInstagram(businessId) {
  const business = await loadWithSecrets(businessId);
  const ig = business.channels.instagram;
  if (!ig.accessToken || ig.connectedVia !== 'facebook' || !ig.pageId) throw new HttpError(409, 'Connect Instagram first.');
  ig.status = await instagramMessagingStatus(ig.pageId, ig.accessToken);
  await business.save();
  return business;
}

/** The two-step verification PIN we set, for the owner to note down. */
export async function whatsappPin(businessId) {
  const business = await loadWithSecrets(businessId);
  return business.channels.whatsapp.pin || null;
}

/** Disconnect Messenger or Instagram; unsubscribes the Page once neither uses it. */
export async function disconnectPageChannel(businessId, channel) {
  const business = await loadWithSecrets(businessId);
  const ch = business.channels[channel];
  const pageId = ch?.pageId;
  const token = ch?.accessToken;
  business.channels[channel] = { enabled: false };
  const stillUsed = ['messenger', 'instagram'].some((c) => c !== channel && business.channels[c]?.pageId === pageId && business.channels[c]?.accessToken);
  if (pageId && token && !stillUsed) {
    await graphRequest(`${base()}/${pageId}/subscribed_apps`, { method: 'DELETE', token }).catch(() => null);
  }
  await business.save();
  return business;
}
