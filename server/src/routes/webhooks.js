import { Router } from 'express';
import { config } from '../config.js';
import { Business, Message, Order } from '../models/index.js';
import { parseWhatsAppWebhook, markWhatsAppRead, downloadWhatsAppMedia } from '../services/channels/whatsapp.js';
import { parseInstagramWebhook, getInstagramProfile } from '../services/channels/instagram.js';
import { verifyMetaSignature } from '../services/channels/graph.js';
import { getMessengerProfile, parseMessengerWebhook } from '../services/channels/pages.js';
import { handleWhatsAppAccountUpdate } from '../services/channels/connect.js';
import { parseTikTokWebhook, verifyTikTokSignature } from '../services/channels/tiktok.js';
import { handleEcho, handleInbound } from '../services/inbox.js';
import { markOrderPaid, paystackKeyFor } from '../services/orders.js';
import { verifyPaystackSignature, verifyTransaction } from '../services/paystack.js';
import { fetchMediaAsDataUrl } from '../services/media.js';
import { processWebhookEvent, recordWebhook, registerWebhookHandler } from '../services/webhookInbox.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('webhooks');

/**
 * Save the verified webhook, answer 200, then process it in the background. If saving fails the
 * error handler answers 500, so the platform retries instead of the event being lost.
 */
async function acceptWebhook(source, body, res) {
  const id = await recordWebhook(source, body);
  res.sendStatus(200);
  processWebhookEvent(id).catch((err) => log.error({ err, source, eventId: String(id) }, 'webhook processing failed'));
}

/** IG/Messenger attachments arrive with a CDN URL; keep a local copy (data URL) when it is small. */
async function resolveInboundMedia(mediaUrl) {
  if (!mediaUrl || !/^https?:\/\//i.test(mediaUrl)) return mediaUrl;
  return (await fetchMediaAsDataUrl(mediaUrl)) || mediaUrl;
}

export const webhooks = Router();

/* ---------- Meta (WhatsApp Cloud API + Instagram) ---------- */

// Subscription handshake when you register the webhook URL in the Meta app dashboard.
webhooks.get('/meta', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  // An unset verify token must never match an empty one.
  if (mode === 'subscribe' && config.meta.verifyToken && token === config.meta.verifyToken)
    return res.status(200).send(challenge);
  res.sendStatus(403);
});

webhooks.post('/meta', async (req, res) => {
  const secrets = [config.meta.appSecret, process.env.INSTAGRAM_APP_SECRET];
  if (secrets.some(Boolean)) {
    if (!verifyMetaSignature(req.rawBody, req.get('x-hub-signature-256'), secrets)) return res.sendStatus(401);
  } else if (!config.devMode) {
    // No app secret configured: only local development (DEV_MODE) may accept unsigned webhooks.
    log.error({ source: 'meta' }, 'META_APP_SECRET is not set; refusing unsigned webhook');
    return res.sendStatus(500);
  }

  // Saved first, then acknowledged quickly; Meta retries if we take too long or answer an error.
  await acceptWebhook('meta', req.body, res);
});
registerWebhookHandler('meta', (body) => processMetaEvent(body));

// A message's delivery status only moves forward; a late "delivered" must not undo "read".
const STATUS_ORDER = ['queued', 'sent', 'delivered', 'read'];

/** Apply a WhatsApp delivery status to the matching message of the business that owns the number. */
async function applyWhatsAppStatus({ phoneNumberId, externalId, status, error }) {
  if (!phoneNumberId || !externalId) return;
  const business = await Business.findOne({ 'channels.whatsapp.phoneNumberId': phoneNumberId }).select('_id');
  if (!business) return;
  const filter = { business: business._id, externalId };
  if (status === 'failed') {
    await Message.updateOne(filter, { $set: { status: 'failed', ...(error ? { error } : {}) } });
    return;
  }
  const rank = STATUS_ORDER.indexOf(status);
  if (rank < 0) return;
  await Message.updateOne({ ...filter, status: { $in: STATUS_ORDER.slice(0, rank) } }, { $set: { status } });
}

export async function processMetaEvent(body) {
  if (body?.object === 'whatsapp_business_account') {
    const { messages, statuses } = parseWhatsAppWebhook(body);
    for (const m of messages) {
      const business = await Business.findOne({
        'channels.whatsapp.phoneNumberId': m.phoneNumberId,
        'channels.whatsapp.enabled': true,
      }).select('+channels.whatsapp.accessToken');
      if (!business) continue;
      let mediaUrl;
      const accessToken = business.channels.whatsapp.accessToken;
      if (m.meta?.mediaId && accessToken) {
        const duplicate = m.externalId && (await Message.exists({ business: business._id, externalId: m.externalId }));
        if (!duplicate) {
          const media = await downloadWhatsAppMedia({ mediaId: m.meta.mediaId, accessToken });
          mediaUrl = media?.dataUrl;
        }
      }
      const result = await handleInbound({ business, channel: 'whatsapp', ...m, mediaUrl });
      if (!result.duplicate && accessToken) {
        markWhatsAppRead({ phoneNumberId: m.phoneNumberId, accessToken, messageId: m.externalId });
      }
    }
    for (const s of statuses) await applyWhatsAppStatus(s);
    // Account events: signup finished, number quality changed, account banned or restricted.
    await handleWhatsAppAccountUpdate(body);
  }

  if (body?.object === 'instagram') {
    const { messages, echoes } = parseInstagramWebhook(body);
    for (const m of messages) {
      const business = await Business.findOne({
        'channels.instagram.igUserId': m.igUserId,
        'channels.instagram.enabled': true,
      }).select('+channels.instagram.accessToken');
      if (!business) continue;
      if (m.externalUserId === m.igUserId) continue; // ignore our own account
      const ig = business.channels.instagram;
      const profile = ig.accessToken
        ? await getInstagramProfile({
            accessToken: ig.accessToken,
            igsid: m.externalUserId,
            connectedVia: ig.connectedVia,
          })
        : {};
      await handleInbound({
        business,
        channel: 'instagram',
        ...m,
        name: profile.name || profile.username,
        mediaUrl: await resolveInboundMedia(m.mediaUrl),
      });
    }
    for (const e of echoes) {
      const business = await Business.findOne({ 'channels.instagram.igUserId': e.igUserId });
      if (business) await handleEcho({ business, channel: 'instagram', ...e });
    }
  }

  // Facebook Messenger (Page messages).
  if (body?.object === 'page') {
    const { messages, echoes } = parseMessengerWebhook(body);
    for (const m of messages) {
      const business = await Business.findOne({
        'channels.messenger.pageId': m.pageId,
        'channels.messenger.enabled': true,
      }).select('+channels.messenger.accessToken');
      if (!business || m.externalUserId === m.pageId) continue;
      const fb = business.channels.messenger;
      const profile = fb.accessToken
        ? await getMessengerProfile({ accessToken: fb.accessToken, psid: m.externalUserId })
        : {};
      await handleInbound({
        business,
        channel: 'messenger',
        ...m,
        name: profile.name,
        mediaUrl: await resolveInboundMedia(m.mediaUrl),
      });
    }
    for (const e of echoes) {
      const business = await Business.findOne({ 'channels.messenger.pageId': e.pageId });
      if (business) await handleEcho({ business, channel: 'messenger', ...e });
    }
  }
}

/* ---------- TikTok (Business Messaging) ---------- */

webhooks.post('/tiktok', async (req, res) => {
  if (config.tiktok.appSecret) {
    if (!verifyTikTokSignature(req.rawBody, req.get('tiktok-signature'), config.tiktok.appSecret))
      return res.sendStatus(401);
  } else if (!config.devMode) {
    // No app secret configured: only local development (DEV_MODE) may accept unsigned webhooks.
    log.error({ source: 'tiktok' }, 'TIKTOK_APP_SECRET is not set; refusing unsigned webhook');
    return res.sendStatus(500);
  }
  await acceptWebhook('tiktok', req.body, res);
});
registerWebhookHandler('tiktok', (body) => processTikTokEvent(body));

export async function processTikTokEvent(body, { echoDelayMs = 2000 } = {}) {
  const ev = parseTikTokWebhook(body);
  if (!ev?.businessId) return;
  if (ev.kind === 'inbound') {
    const business = await Business.findOne({
      'channels.tiktok.businessId': ev.businessId,
      'channels.tiktok.enabled': true,
    });
    if (!business || !ev.externalUserId) return;
    const { kind, businessId, ...m } = ev;
    await handleInbound({ business, channel: 'tiktok', ...m });
    return;
  }
  // Our own replies come back as echoes too; wait a moment so the sent message (and its id) is saved first.
  if (echoDelayMs) await new Promise((r) => setTimeout(r, echoDelayMs));
  const business = await Business.findOne({ 'channels.tiktok.businessId': ev.businessId });
  if (business && ev.externalUserId) await handleEcho({ business, channel: 'tiktok', ...ev });
}

/* ---------- Paystack ---------- */

webhooks.post('/paystack', async (req, res) => {
  const event = req.body;
  const reference = event?.data?.reference;
  const order = reference ? await Order.findOne({ paymentReference: reference }) : null;
  const secretKey = order ? await paystackKeyFor(order.business) : config.paystackSecretKey;

  if (!verifyPaystackSignature(req.rawBody, req.get('x-paystack-signature'), secretKey)) return res.sendStatus(401);
  // Only successful charges for our orders need work; acknowledge the rest without storing them.
  if (event.event !== 'charge.success' || !order) return res.sendStatus(200);
  await acceptWebhook('paystack', event, res);
});
registerWebhookHandler('paystack', (body) => processPaystackEvent(body));

/** A verified charge.success: confirm it with Paystack, then mark the order paid (idempotent). Throws to be retried. */
export async function processPaystackEvent(body) {
  const reference = body?.data?.reference;
  if (body?.event !== 'charge.success' || !reference) return;
  const order = await Order.findOne({ paymentReference: reference });
  if (!order) return;
  const secretKey = await paystackKeyFor(order.business);
  // Double-check with Paystack before trusting the webhook.
  const tx = await verifyTransaction({ secretKey, reference });
  if (tx.status === 'success') await markOrderPaid(reference, { paidAmountMinor: tx.amount });
}
