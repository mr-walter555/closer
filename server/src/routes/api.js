import { Router } from 'express';
import mongoose from 'mongoose';
import { Brief, Business, Conversation, Customer, DeliveryZone, Message, Order, Product } from '../models/index.js';
import { getUserProfile, loadBusiness, requireUser } from '../middleware/auth.js';
import { HttpError, pick } from '../utils/http.js';
import { checkBoolean, checkNumber, checkStringList, checkText, checkUrl } from '../utils/validate.js';
import { sendOutbound, sendPolicy, addSystemNote, sendTemplate } from '../services/messaging.js';
import { scheduleAgentReply } from '../services/agentQueue.js';
import { createPaymentRequest, markOrderPaid } from '../services/orders.js';
import { sendOrderFollowUp } from '../services/followups.js';
import { publishEvent } from '../services/events.js';
import { sendBriefToWhatsApp } from '../services/briefWhatsApp.js';
import { runBirthdayCampaigns } from '../services/campaigns.js';
import { computeRangeStats, generateBrief } from '../services/brief.js';
import { formatMoney } from '../utils/money.js';
import { config } from '../config.js';
import { SECRET_SELECT, serializeBusiness } from '../services/businessView.js';
import { channels } from './channels.js';
import { events } from './events.js';

export const api = Router();
api.use(requireUser);

/* ---------- Businesses ---------- */

api.get('/me', async (req, res) => {
  const [businesses, profile] = await Promise.all([
    Business.find({ $or: [{ ownerId: req.userId }, { memberIds: req.userId }] }).select(
      'name logo currency createdAt ownerId'
    ),
    getUserProfile(req.userId),
  ]);
  const owns = businesses.some((b) => b.ownerId === req.userId);
  res.json({
    userId: req.userId,
    user: { ...profile, role: owns || !businesses.length ? 'owner' : 'member' },
    businesses,
  });
});

api.post('/businesses', async (req, res) => {
  checkText(req.body, { name: 120, currency: 8, timezone: 64 });
  const name = String(req.body?.name || '').trim();
  if (!name) throw new HttpError(400, 'Business name is required');
  const business = await Business.create({ ownerId: req.userId, name, ...pick(req.body, ['currency', 'timezone']) });
  res.status(201).json(serializeBusiness(business));
});

// Everything below acts on one business.
api.use(loadBusiness);

const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
const LOGO_MAX_CHARS = 400_000; // ≈ 300KB of image once base64-decoded

const AGENT_FIELDS = [
  'enabled',
  'displayName',
  'persona',
  'instructions',
  'handoffKeywords',
  'maxDiscountPercent',
  'tone',
  'autoPaymentLinks',
  'requireApproval',
  'handoffOrderOver',
  'followUpsEnabled',
  'followUpAfterHours',
  'birthdayEnabled',
  'birthdayTemplate',
];

api.get('/business', async (req, res) => {
  const secrets = await Business.findById(req.business._id).select(SECRET_SELECT);
  res.json(serializeBusiness(req.business, secrets));
});

api.patch('/business', async (req, res) => {
  const b = await Business.findById(req.business._id).select(SECRET_SELECT);
  if (b.ownerId !== req.userId) throw new HttpError(403, 'Only the owner can change settings');
  const body = req.body || {};
  checkText(body, { name: 120, currency: 8, timezone: 64, ownerWhatsApp: 32, briefTemplateName: 128 });
  if (body.agent) {
    checkText(body.agent, { displayName: 60, persona: 2000, instructions: 8000, birthdayTemplate: 128 });
    checkStringList(body.agent.handoffKeywords, 'handoffKeywords', { maxItems: 50, maxLength: 60 });
    checkNumber(body.agent.maxDiscountPercent, 'maxDiscountPercent', { min: 0, max: 100 });
    checkNumber(body.agent.handoffOrderOver, 'handoffOrderOver', { min: 0 });
    checkNumber(body.agent.followUpAfterHours, 'followUpAfterHours', { min: 1, max: 168 });
  }
  if (body.paystack) {
    // https only, except plain http while developing locally (DEV_MODE).
    checkUrl(body.paystack.callbackUrl, 'Paystack callback URL', { allowHttp: config.devMode });
    checkText(body.paystack, { secretKey: 200 });
  }
  if (body.bankTransfer) checkText(body.bankTransfer, { bankName: 100, accountName: 100, accountNumber: 20 });
  checkStringList(body.memberIds, 'memberIds', { maxItems: 50, maxLength: 100 });
  Object.assign(b, pick(body, ['name', 'currency', 'timezone', 'ownerWhatsApp', 'briefTemplateName']));
  // Logo: a PNG/JPG/WebP data URL, or null / '' to remove it.
  if (body.logo !== undefined) {
    if (body.logo === null || body.logo === '') b.logo = undefined;
    else if (typeof body.logo !== 'string' || !LOGO_RE.test(body.logo) || body.logo.length > LOGO_MAX_CHARS) {
      throw new HttpError(400, 'Logo must be a PNG, JPG or WebP image under 300KB');
    } else b.logo = body.logo;
  }
  if (body.agent) {
    Object.assign(b.agent, pick(body.agent, AGENT_FIELDS));
    if (body.agent.handoffWhen)
      Object.assign(b.agent.handoffWhen, pick(body.agent.handoffWhen, ['upset', 'bigOrder', 'asksHuman']));
  }
  // Channels are connected through /channels/* (Meta's popups). Here: the "replies here" switches,
  // plus hand-entered IDs and tokens, which are a development-only fallback.
  for (const key of ['whatsapp', 'instagram', 'messenger', 'tiktok']) {
    const input = body.channels?.[key];
    if (input?.enabled !== undefined)
      b.channels[key].enabled = Boolean(input.enabled) && Boolean(b.channels[key].accessToken || input.accessToken);
  }
  if (!config.isProd && body.channels?.whatsapp) {
    const input = body.channels.whatsapp;
    Object.assign(b.channels.whatsapp, pick(input, ['phoneNumberId', 'businessAccountId', 'displayPhone']));
    if (input.accessToken)
      Object.assign(b.channels.whatsapp, { accessToken: input.accessToken, status: 'connected', lastError: undefined });
  }
  if (!config.isProd && body.channels?.instagram) {
    const input = body.channels.instagram;
    Object.assign(b.channels.instagram, pick(input, ['igUserId', 'username']));
    if (input.accessToken)
      Object.assign(b.channels.instagram, {
        accessToken: input.accessToken,
        connectedVia: input.connectedVia === 'facebook' ? 'facebook' : 'instagram_login',
      });
  }
  if (body.paystack) {
    if (body.paystack.callbackUrl !== undefined) b.paystack.callbackUrl = body.paystack.callbackUrl;
    if (body.paystack.secretKey) b.paystack.secretKey = body.paystack.secretKey;
  }
  if (body.bankTransfer)
    b.bankTransfer = {
      ...b.bankTransfer?.toObject?.(),
      ...pick(body.bankTransfer, ['bankName', 'accountName', 'accountNumber']),
    };
  if (Array.isArray(body.memberIds)) b.memberIds = body.memberIds.map(String);
  await b.save();
  publishEvent(b._id, { type: 'business' });
  res.json(serializeBusiness(b));
});

/* ---------- Channels (Meta connect flows) ---------- */

api.use('/channels', channels);

/* ---------- Live updates (Server-Sent Events) ---------- */

api.use('/events', events);

/* ---------- Conversations ---------- */

api.get('/conversations', async (req, res) => {
  const filter = { business: req.business._id };
  if (req.query.mode) filter.mode = req.query.mode;
  if (req.query.channel) filter.channel = req.query.channel;
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const customers = await Customer.find({ business: req.business._id, $or: [{ name: rx }, { phone: rx }] }).select(
      '_id'
    );
    filter.$or = [{ customer: { $in: customers.map((c) => c._id) } }, { lastMessagePreview: rx }];
  }
  const conversations = await Conversation.find(filter)
    .sort({ lastMessageAt: -1 })
    .limit(Math.min(Number(req.query.limit) || 50, 200))
    .populate('customer', 'name phone identities tags');
  res.json(conversations.map((c) => ({ ...c.toObject(), windowOpen: c.windowOpen() })));
});

async function findConversation(req) {
  const c = await Conversation.findOne({ _id: req.params.id, business: req.business._id }).populate('customer');
  if (!c) throw new HttpError(404, 'Conversation not found');
  return c;
}

api.get('/conversations/:id', async (req, res) => {
  const c = await findConversation(req);
  // The most recent 500 messages, returned oldest first.
  const messages = (await Message.find({ conversation: c._id }).sort({ createdAt: -1, _id: -1 }).limit(500)).reverse();
  const orders = await Order.find({ customer: c.customer._id }).sort({ createdAt: -1 }).limit(10);
  const policy = sendPolicy(c, 'agent');
  res.json({
    conversation: { ...c.toObject(), windowOpen: c.windowOpen() },
    messages,
    orders,
    canReply: policy.allowed,
    replyBlockedReason: policy.reason,
    humanAgentTag: policy.humanAgentTag,
  });
});

api.post('/conversations/:id/read', async (req, res) => {
  const c = await findConversation(req);
  c.unread = 0;
  await c.save();
  publishEvent(req.business._id, { type: 'conversation', id: String(c._id) });
  res.json({ ok: true });
});

// A team member replies. Replying automatically takes the conversation over from the AI.
api.post('/conversations/:id/messages', async (req, res) => {
  const c = await findConversation(req);
  if (c.mode === 'ai') {
    c.mode = 'human';
    c.handoffReason = 'Team member replied';
    c.assignedTo = req.userId;
    await c.save();
  }
  checkText(req.body, { text: 4096 });
  // A manual reply supersedes any pending AI draft.
  await Message.deleteMany({ conversation: c._id, status: 'draft' });
  const message = await sendOutbound({
    conversationId: c._id,
    text: req.body?.text,
    sender: 'agent',
    agentId: req.userId,
  });
  res.status(201).json(message);
});

// Switch between AI and human (or close).
api.post('/conversations/:id/mode', async (req, res) => {
  const c = await findConversation(req);
  checkText(req.body, { reason: 200 });
  const mode = req.body?.mode;
  if (!['ai', 'human', 'closed'].includes(mode)) throw new HttpError(400, 'mode must be ai, human or closed');
  c.mode = mode;
  if (mode === 'human') {
    c.assignedTo = req.userId;
    c.handoffReason = req.body?.reason || 'Taken over by team member';
  }
  if (mode === 'ai') {
    c.handoffReason = undefined;
    await Message.deleteMany({ conversation: c._id, status: 'draft' });
  }
  await c.save();
  await addSystemNote(
    c,
    mode === 'ai' ? 'AI resumed' : mode === 'human' ? 'Team member took over' : 'Conversation closed'
  );
  // If the customer is waiting, let the AI pick up straight away.
  if (mode === 'ai' && req.body?.replyNow) scheduleAgentReply(c._id);
  publishEvent(req.business._id, { type: 'conversation', id: String(c._id) });
  res.json({ ...c.toObject(), windowOpen: c.windowOpen() });
});

// Send an approved WhatsApp template (also works after the 24-hour window has closed).
api.post('/conversations/:id/template', async (req, res) => {
  const c = await findConversation(req);
  const { name, language, bodyParams, body } = req.body || {};
  checkText(req.body, { name: 512, language: 16, body: 1024 });
  if (!String(name || '').trim()) throw new HttpError(400, 'Template name is required');
  const params = Array.isArray(bodyParams) ? bodyParams.map(String) : [];
  if (params.length > 10) throw new HttpError(400, 'A template can take at most 10 variables');
  if (params.some((p) => p.length > 1024))
    throw new HttpError(400, 'Each template variable must be at most 1024 characters');
  const message = await sendTemplate({
    conversationId: c._id,
    name: String(name).trim(),
    language: String(language || 'en_US'),
    bodyParams: params,
    body,
    sender: 'agent',
    agentId: req.userId,
  });
  res.status(201).json(message);
});

/* ---------- AI draft replies (approval / shadow mode) ---------- */

// Send a draft the AI wrote, exactly as if the agent replied. A closed messaging window keeps the draft.
api.post('/messages/:id/approve', async (req, res) => {
  const draft = await Message.findOne({ _id: req.params.id, business: req.business._id, status: 'draft' });
  if (!draft) throw new HttpError(404, 'Draft not found');
  const meta = { ...(draft.meta || {}) };
  delete meta.draft;
  const sent = await sendOutbound({
    conversationId: draft.conversation,
    text: draft.text,
    sender: 'ai',
    type: draft.type || 'text',
    meta,
  });
  await draft.deleteOne();
  publishEvent(req.business._id, { type: 'conversation', id: String(draft.conversation) });
  res.status(201).json(sent);
});

api.post('/messages/:id/discard', async (req, res) => {
  const draft = await Message.findOne({ _id: req.params.id, business: req.business._id, status: 'draft' });
  if (!draft) throw new HttpError(404, 'Draft not found');
  await draft.deleteOne();
  publishEvent(req.business._id, { type: 'conversation', id: String(draft.conversation) });
  res.json({ ok: true });
});

/* ---------- Customers ---------- */

api.get('/customers', async (req, res) => {
  const filter = { business: req.business._id };
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { phone: rx }, { email: rx }, { tags: rx }];
  }
  res.json(await Customer.find(filter).sort({ lastSeenAt: -1 }).limit(200));
});

api.get('/customers/:id', async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, business: req.business._id });
  if (!customer) throw new HttpError(404, 'Customer not found');
  const [orders, conversations] = await Promise.all([
    Order.find({ customer: customer._id }).sort({ createdAt: -1 }).limit(20),
    Conversation.find({ customer: customer._id }).select('channel mode lastMessageAt'),
  ]);
  res.json({ customer, orders, conversations });
});

api.patch('/customers/:id', async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, business: req.business._id });
  if (!customer) throw new HttpError(404, 'Customer not found');
  const body = req.body || {};
  checkText(body, { name: 120, email: 200, phone: 32, birthday: 20, notes: 2000 });
  checkStringList(body.tags, 'tags', { maxItems: 50, maxLength: 50 });
  checkStringList(body.removeFacts, 'removeFacts', { maxItems: 100, maxLength: 60 });
  if (body.setFacts !== undefined) {
    if (!Array.isArray(body.setFacts) || body.setFacts.length > 50)
      throw new HttpError(400, 'setFacts must be a list of at most 50 items');
    for (const f of body.setFacts) checkText(f, { key: 60, value: 500 });
  }
  Object.assign(customer, pick(body, ['name', 'email', 'phone', 'birthday', 'notes', 'tags']));
  for (const f of body.setFacts || []) if (f?.key && f?.value) customer.setFact(f.key, f.value, 'agent');
  if (body.removeFacts?.length) customer.facts = customer.facts.filter((f) => !body.removeFacts.includes(f.key));
  await customer.save();
  publishEvent(req.business._id, { type: 'customer', id: String(customer._id) });
  res.json(customer);
});

/* ---------- Products ---------- */

const PRODUCT_FIELDS = [
  'name',
  'sku',
  'description',
  'price',
  'stock',
  'leadTimeDays',
  'category',
  'imageUrl',
  'active',
];

/** Checks the product fields that were sent (create and edit). */
function checkProduct(body = {}) {
  checkText(body, { name: 200, sku: 100, description: 4000, category: 100 });
  checkNumber(body.price, 'price', { min: 0 });
  checkNumber(body.stock, 'stock', { min: 0, integer: true, nullable: true });
  checkNumber(body.leadTimeDays, 'leadTimeDays', { min: 0, max: 365, integer: true, nullable: true });
  checkUrl(body.imageUrl, 'imageUrl');
  checkBoolean(body.active, 'active');
}

api.get('/products', async (req, res) => {
  res.json(await Product.find({ business: req.business._id }).sort({ name: 1 }));
});
api.post('/products', async (req, res) => {
  checkProduct(req.body);
  const p = await Product.create({ ...pick(req.body, PRODUCT_FIELDS), business: req.business._id });
  publishEvent(req.business._id, { type: 'product', id: String(p._id) });
  res.status(201).json(p);
});
api.patch('/products/:id', async (req, res) => {
  checkProduct(req.body);
  const p = await Product.findOneAndUpdate(
    { _id: req.params.id, business: req.business._id },
    { $set: pick(req.body, PRODUCT_FIELDS) },
    { returnDocument: 'after', runValidators: true }
  );
  if (!p) throw new HttpError(404, 'Product not found');
  publishEvent(req.business._id, { type: 'product', id: String(p._id) });
  res.json(p);
});
api.delete('/products/:id', async (req, res) => {
  // Soft delete keeps old orders readable.
  const p = await Product.findOneAndUpdate(
    { _id: req.params.id, business: req.business._id },
    { $set: { active: false } },
    { returnDocument: 'after' }
  );
  if (!p) throw new HttpError(404, 'Product not found');
  publishEvent(req.business._id, { type: 'product', id: String(p._id) });
  res.json(p);
});

/* ---------- Delivery zones ---------- */

/**
 * Turns a zone form into stored fields. A full save (it has `name`) also resets the pickup-only
 * fields, because the client leaves `type` and `hours` out when a zone is switched back to delivery.
 */
export function zoneUpdate(body = {}) {
  const out = pick(body, ['name', 'areas', 'fee', 'minDays', 'maxDays', 'active']);
  if (out.areas !== undefined && !Array.isArray(out.areas)) throw new HttpError(400, 'areas must be a list');
  if ('name' in body) {
    out.type = body.type === 'pickup' ? 'pickup' : 'delivery';
    out.hours = out.type === 'pickup' ? String(body.hours || '').trim() : '';
  }
  return out;
}

async function zoneOrderCounts(businessId) {
  const since = new Date(Date.now() - 30 * 86400000);
  const rows = await Order.aggregate([
    {
      $match: {
        business: new mongoose.Types.ObjectId(String(businessId)),
        deliveryZone: { $exists: true },
        createdAt: { $gte: since },
      },
    },
    { $group: { _id: '$deliveryZone', n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

const zoneView = (z, counts) => ({ ...z.toObject(), ordersLast30: counts?.get(String(z._id)) || 0 });

async function findZone(req) {
  const z = await DeliveryZone.findOne({ _id: req.params.id, business: req.business._id });
  if (!z) throw new HttpError(404, 'Delivery zone not found');
  return z;
}

api.get('/delivery-zones', async (req, res) => {
  const [zones, counts] = await Promise.all([
    DeliveryZone.find({ business: req.business._id }).sort({ createdAt: 1 }),
    zoneOrderCounts(req.business._id),
  ]);
  res.json(zones.map((z) => zoneView(z, counts)));
});
api.post('/delivery-zones', async (req, res) => {
  const z = await DeliveryZone.create({ ...zoneUpdate({ name: '', ...req.body }), business: req.business._id });
  publishEvent(req.business._id, { type: 'business' });
  res.status(201).json(zoneView(z));
});
api.patch('/delivery-zones/:id', async (req, res) => {
  const z = await findZone(req);
  Object.assign(z, zoneUpdate(req.body));
  await z.save();
  publishEvent(req.business._id, { type: 'business' });
  res.json(zoneView(z, await zoneOrderCounts(req.business._id)));
});
api.delete('/delivery-zones/:id', async (req, res) => {
  const z = await findZone(req);
  await z.deleteOne();
  publishEvent(req.business._id, { type: 'business' });
  res.json({ ok: true });
});

/* ---------- Orders ---------- */

api.get('/orders', async (req, res) => {
  const filter = { business: req.business._id };
  if (req.query.status) filter.status = req.query.status;
  res.json(await Order.find(filter).sort({ createdAt: -1 }).limit(200).populate('customer', 'name phone'));
});

// A team member creates a payment link from the inbox and sends it.
api.post('/conversations/:id/payment-link', async (req, res) => {
  const c = await findConversation(req);
  checkText(req.body, { note: 2000 });
  const order = await createPaymentRequest({
    business: req.business,
    customer: c.customer,
    conversation: c,
    items: req.body?.items,
    discountPercent: req.body?.discountPercent,
    deliveryZoneId: req.body?.deliveryZoneId,
    note: req.body?.note,
    createdBy: 'agent',
  });
  let message = null;
  if (req.body?.send !== false) {
    const lines = order.items.map((i) => `${i.quantity} x ${i.name}`).join(', ');
    const delivery = order.deliveryFee
      ? ` (includes ${formatMoney(order.deliveryFee, order.currency)} delivery${order.deliveryZoneName ? ` to ${order.deliveryZoneName}` : ''})`
      : '';
    const bankTransfer = order.paymentMethod === 'bank_transfer';
    const text = bankTransfer
      ? `Please transfer ${formatMoney(order.total, order.currency)}${delivery} for ${lines} to:\n${order.bankTransfer.bankName}\nAccount name: ${order.bankTransfer.accountName}\nAccount number: ${order.bankTransfer.accountNumber}\nReference: ${order.paymentReference}\nOur team will confirm once payment is received.`
      : `Here's your payment link for ${lines}${delivery}: ${order.paymentUrl}`;
    message = await sendOutbound({
      conversationId: c._id,
      sender: 'agent',
      agentId: req.userId,
      type: bankTransfer ? 'payment_request' : 'payment_link',
      text,
      meta: { orderIds: [String(order._id)] },
    });
  }
  res.status(201).json({ order, message });
});

api.post('/orders/:id/mark-paid', async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, business: req.business._id });
  if (!order) throw new HttpError(404, 'Order not found');
  if (order.paymentMethod !== 'bank_transfer')
    throw new HttpError(400, 'Only bank-transfer orders can be manually confirmed');
  const paid = await markOrderPaid(order.paymentReference, { confirmedBy: req.userId });
  res.json(paid);
});

// A team member sends a reminder for an unpaid link right now.
api.post('/orders/:id/follow-up', async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, business: req.business._id });
  if (!order) throw new HttpError(404, 'Order not found');
  if (order.status !== 'pending_payment') throw new HttpError(409, 'Only unpaid orders can be followed up');
  const conversation = order.conversation
    ? await Conversation.findOne({ _id: order.conversation, business: req.business._id })
    : null;
  if (!conversation) throw new HttpError(400, 'This order has no conversation to message');
  const message = await sendOrderFollowUp({
    order,
    business: req.business,
    conversation,
    sender: 'agent',
    agentId: req.userId,
  });
  res.status(201).json({ order, message });
});

// A team member moves an order along: paid → delivered, or (unpaid) → cancelled.
const ORDER_TRANSITIONS = { paid: ['fulfilled'], pending_payment: ['cancelled'] };

api.patch('/orders/:id', async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, business: req.business._id });
  if (!order) throw new HttpError(404, 'Order not found');
  const status = req.body?.status;
  if (!(ORDER_TRANSITIONS[order.status] || []).includes(status)) {
    throw new HttpError(409, `A ${order.status} order cannot be changed to ${status}`);
  }
  order.status = status;
  if (status === 'fulfilled') order.fulfilledAt = new Date();
  await order.save();
  if (order.conversation) {
    const conversation = await Conversation.findById(order.conversation);
    if (conversation) {
      await addSystemNote(
        conversation,
        status === 'fulfilled'
          ? `Order ${order.paymentReference} marked delivered`
          : `Order ${order.paymentReference} cancelled`
      );
    }
  }
  publishEvent(req.business._id, { type: 'order', id: String(order._id) });
  res.json(order);
});

/* ---------- Dashboard stats (computed live, independent of the daily brief) ---------- */

api.get('/stats', async (req, res) => {
  const days = Number(req.query.days) === 14 ? 14 : 7;
  const [current, previous] = await Promise.all([
    computeRangeStats(req.business, { days }),
    computeRangeStats(req.business, { days, offset: 1 }),
  ]);
  res.json({ days, current, previous });
});

/* ---------- Money Brief ---------- */

api.get('/briefs', async (req, res) => {
  res.json(await Brief.find({ business: req.business._id }).sort({ date: -1 }).limit(30));
});
api.post('/briefs/generate', async (req, res) => {
  const day = req.body?.date;
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new HttpError(400, 'date must be YYYY-MM-DD');
  res.json(await generateBrief(req.business, day));
});
// Send a saved brief to the owner's WhatsApp (approved template).
api.post('/briefs/:id/whatsapp', async (req, res) => {
  const brief = await Brief.findOne({ _id: req.params.id, business: req.business._id });
  if (!brief) throw new HttpError(404, 'Brief not found');
  const result = await sendBriefToWhatsApp(req.business, brief);
  if (!result.sent) throw new HttpError(result.status || 502, result.reason);
  res.json(result);
});

/* ---------- Birthday greetings (WhatsApp template once a year) ---------- */

api.post('/campaigns/birthday/run', async (req, res) => {
  if (req.business.ownerId !== req.userId) throw new HttpError(403, 'Only the owner can send birthday greetings');
  res.json(await runBirthdayCampaigns({ businessId: req.business._id }));
});
