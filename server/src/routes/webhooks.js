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
  if (mode === 'subscribe' && token === config.meta.verifyToken) return res.status(200).send(challenge);
  res.sendStatus(403);
});

webhooks.post('/meta', async (req, res) => {
  const secrets = [config.meta.appSecret, process.env.INSTAGRAM_APP_SECRET];
  if (secrets.some(Boolean)) {
    if (!verifyMetaSignature(req.rawBody, req.get('x-hub-signature-256'), secrets)) return res.sendStatus(401);
  } else if (config.isProd) {
    return res.sendStatus(500); // refuse unsigned traffic in production
  }

  // Acknowledge immediately; Meta retries if we take too long.
  res.sendStatus(200);
  processMetaEvent(req.body).catch((err) => console.error('[webhook/meta]', err));
});

export async function processMetaEvent(body) {
  if (body?.object === 'whatsapp_business_account') {
    const { messages, statuses } = parseWhatsAppWebhook(body);
    for (const m of messages) {
      const business = await Business.findOne({ 'channels.whatsapp.phoneNumberId': m.phoneNumberId, 'channels.whatsapp.enabled': true }).select(
        '+channels.whatsapp.accessToken'
      );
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
    for (const s of statuses) {
      await Message.updateOne({ externalId: s.externalId }, { $set: { status: s.status === 'failed' ? 'failed' : s.status, ...(s.error ? { error: s.error } : {}) } });
    }
    // Account events: signup finished, number quality changed, account banned or restricted.
    await handleWhatsAppAccountUpdate(body);
  }

  if (body?.object === 'instagram') {
    const { messages, echoes } = parseInstagramWebhook(body);
    for (const m of messages) {
      const business = await Business.findOne({ 'channels.instagram.igUserId': m.igUserId, 'channels.instagram.enabled': true }).select(
        '+channels.instagram.accessToken'
      );
      if (!business) continue;
      if (m.externalUserId === m.igUserId) continue; // ignore our own account
      const ig = business.channels.instagram;
      const profile = ig.accessToken ? await getInstagramProfile({ accessToken: ig.accessToken, igsid: m.externalUserId, connectedVia: ig.connectedVia }) : {};
      await handleInbound({ business, channel: 'instagram', ...m, name: profile.name || profile.username, mediaUrl: await resolveInboundMedia(m.mediaUrl) });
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
      const business = await Business.findOne({ 'channels.messenger.pageId': m.pageId, 'channels.messenger.enabled': true }).select(
        '+channels.messenger.accessToken'
      );
      if (!business || m.externalUserId === m.pageId) continue;
      const fb = business.channels.messenger;
      const profile = fb.accessToken ? await getMessengerProfile({ accessToken: fb.accessToken, psid: m.externalUserId }) : {};
      await handleInbound({ business, channel: 'messenger', ...m, name: profile.name, mediaUrl: await resolveInboundMedia(m.mediaUrl) });
    }
    for (const e of echoes) {
      const business = await Business.findOne({ 'channels.messenger.pageId': e.pageId });
      if (business) await handleEcho({ business, channel: 'messenger', ...e });
    }
  }
}

/* ---------- TikTok (Business Messaging) ---------- */

webhooks.post('/tiktok', (req, res) => {
  if (config.tiktok.appSecret) {
    if (!verifyTikTokSignature(req.rawBody, req.get('tiktok-signature'), config.tiktok.appSecret)) return res.sendStatus(401);
  } else if (config.isProd) {
    return res.sendStatus(500);
  }
  res.sendStatus(200);
  processTikTokEvent(req.body).catch((err) => console.error('[webhook/tiktok]', err));
});

export async function processTikTokEvent(body, { echoDelayMs = 2000 } = {}) {
  const ev = parseTikTokWebhook(body);
  if (!ev?.businessId) return;
  if (ev.kind === 'inbound') {
    const business = await Business.findOne({ 'channels.tiktok.businessId': ev.businessId, 'channels.tiktok.enabled': true });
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
  res.sendStatus(200);

  if (event.event !== 'charge.success' || !order) return;
  try {
    // Double-check with Paystack before trusting the webhook.
    const tx = await verifyTransaction({ secretKey, reference });
    if (tx.status === 'success') await markOrderPaid(reference, { paidAmountMinor: tx.amount });
  } catch (err) {
    console.error('[webhook/paystack]', err.message);
  }
});
