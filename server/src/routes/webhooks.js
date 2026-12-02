import { Router } from 'express';
import { config } from '../config.js';
import { Business, Message, Order } from '../models/index.js';
import { parseWhatsAppWebhook, markWhatsAppRead } from '../services/channels/whatsapp.js';
import { parseInstagramWebhook, getInstagramProfile } from '../services/channels/instagram.js';
import { verifyMetaSignature } from '../services/channels/graph.js';
import { handleEcho, handleInbound } from '../services/inbox.js';
import { markOrderPaid, paystackKeyFor } from '../services/orders.js';
import { verifyPaystackSignature, verifyTransaction } from '../services/paystack.js';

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
      const result = await handleInbound({ business, channel: 'whatsapp', ...m });
      if (!result.duplicate && business.channels.whatsapp.accessToken) {
        markWhatsAppRead({ phoneNumberId: m.phoneNumberId, accessToken: business.channels.whatsapp.accessToken, messageId: m.externalId });
      }
    }
    for (const s of statuses) {
      await Message.updateOne({ externalId: s.externalId }, { $set: { status: s.status === 'failed' ? 'failed' : s.status, ...(s.error ? { error: s.error } : {}) } });
    }
  }

  if (body?.object === 'instagram') {
    const { messages, echoes } = parseInstagramWebhook(body);
    for (const m of messages) {
      const business = await Business.findOne({ 'channels.instagram.igUserId': m.igUserId, 'channels.instagram.enabled': true }).select(
        '+channels.instagram.accessToken'
      );
      if (!business) continue;
      if (m.externalUserId === m.igUserId) continue; // ignore our own account
      const profile = business.channels.instagram.accessToken
        ? await getInstagramProfile({ accessToken: business.channels.instagram.accessToken, igsid: m.externalUserId })
        : {};
      await handleInbound({ business, channel: 'instagram', ...m, name: profile.name || profile.username });
    }
    for (const e of echoes) {
      const business = await Business.findOne({ 'channels.instagram.igUserId': e.igUserId });
      if (business) await handleEcho({ business, channel: 'instagram', ...e });
    }
  }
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
