import { Router } from 'express';
import { Brief, Business, Conversation, Customer, Message, Order, Product } from '../models/index.js';
import { loadBusiness, requireUser } from '../middleware/auth.js';
import { HttpError, pick } from '../utils/http.js';
import { sendOutbound, sendPolicy, addSystemNote } from '../services/messaging.js';
import { scheduleAgentReply } from '../services/agentQueue.js';
import { createPaymentLink } from '../services/orders.js';
import { generateBrief } from '../services/brief.js';

export const api = Router();
api.use(requireUser);

/* ---------- Businesses ---------- */

api.get('/me', async (req, res) => {
  const businesses = await Business.find({ $or: [{ ownerId: req.userId }, { memberIds: req.userId }] }).select('name currency createdAt ownerId');
  res.json({ userId: req.userId, businesses });
});

api.post('/businesses', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) throw new HttpError(400, 'Business name is required');
  const business = await Business.create({ ownerId: req.userId, name, ...pick(req.body, ['currency', 'timezone']) });
  res.status(201).json(serializeBusiness(business));
});

// Everything below acts on one business.
api.use(loadBusiness);

function serializeBusiness(b, withSecrets) {
  const o = b.toObject();
  const s = withSecrets || b;
  o.channels.whatsapp.hasToken = Boolean(s.channels?.whatsapp?.accessToken);
  o.channels.instagram.hasToken = Boolean(s.channels?.instagram?.accessToken);
  o.paystack = { callbackUrl: o.paystack?.callbackUrl, hasKey: Boolean(s.paystack?.secretKey) };
  delete o.channels.whatsapp.accessToken;
  delete o.channels.instagram.accessToken;
  return o;
}

api.get('/business', async (req, res) => {
  const secrets = await Business.findById(req.business._id).select('+channels.whatsapp.accessToken +channels.instagram.accessToken +paystack.secretKey');
  res.json(serializeBusiness(req.business, secrets));
});

api.patch('/business', async (req, res) => {
  const b = await Business.findById(req.business._id).select('+channels.whatsapp.accessToken +channels.instagram.accessToken +paystack.secretKey');
  if (b.ownerId !== req.userId) throw new HttpError(403, 'Only the owner can change settings');
  const body = req.body || {};
  Object.assign(b, pick(body, ['name', 'currency', 'timezone']));
  if (body.agent) Object.assign(b.agent, pick(body.agent, ['enabled', 'displayName', 'persona', 'instructions', 'handoffKeywords', 'maxDiscountPercent']));
  if (body.channels?.whatsapp) {
    Object.assign(b.channels.whatsapp, pick(body.channels.whatsapp, ['enabled', 'phoneNumberId', 'businessAccountId', 'displayPhone']));
    if (body.channels.whatsapp.accessToken) b.channels.whatsapp.accessToken = body.channels.whatsapp.accessToken;
  }
  if (body.channels?.instagram) {
    Object.assign(b.channels.instagram, pick(body.channels.instagram, ['enabled', 'igUserId', 'username']));
    if (body.channels.instagram.accessToken) b.channels.instagram.accessToken = body.channels.instagram.accessToken;
  }
  if (body.paystack) {
    if (body.paystack.callbackUrl !== undefined) b.paystack.callbackUrl = body.paystack.callbackUrl;
    if (body.paystack.secretKey) b.paystack.secretKey = body.paystack.secretKey;
  }
  if (Array.isArray(body.memberIds)) b.memberIds = body.memberIds.map(String);
  await b.save();
  res.json(serializeBusiness(b));
});

/* ---------- Conversations ---------- */

api.get('/conversations', async (req, res) => {
  const filter = { business: req.business._id };
  if (req.query.mode) filter.mode = req.query.mode;
  if (req.query.channel) filter.channel = req.query.channel;
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const customers = await Customer.find({ business: req.business._id, $or: [{ name: rx }, { phone: rx }] }).select('_id');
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
  const messages = await Message.find({ conversation: c._id }).sort({ createdAt: 1 }).limit(500);
  const orders = await Order.find({ customer: c.customer._id }).sort({ createdAt: -1 }).limit(10);
  const policy = sendPolicy(c, 'agent');
  res.json({ conversation: { ...c.toObject(), windowOpen: c.windowOpen() }, messages, orders, canReply: policy.allowed, replyBlockedReason: policy.reason, humanAgentTag: policy.humanAgentTag });
});

api.post('/conversations/:id/read', async (req, res) => {
  const c = await findConversation(req);
  c.unread = 0;
  await c.save();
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
  const message = await sendOutbound({ conversationId: c._id, text: req.body?.text, sender: 'agent', agentId: req.userId });
  res.status(201).json(message);
});

// Switch between AI and human (or close).
api.post('/conversations/:id/mode', async (req, res) => {
  const c = await findConversation(req);
  const mode = req.body?.mode;
  if (!['ai', 'human', 'closed'].includes(mode)) throw new HttpError(400, 'mode must be ai, human or closed');
  c.mode = mode;
  if (mode === 'human') {
    c.assignedTo = req.userId;
    c.handoffReason = req.body?.reason || 'Taken over by team member';
  }
  if (mode === 'ai') c.handoffReason = undefined;
  await c.save();
  await addSystemNote(c, mode === 'ai' ? 'AI resumed' : mode === 'human' ? 'Team member took over' : 'Conversation closed');
  // If the customer is waiting, let the AI pick up straight away.
  if (mode === 'ai' && req.body?.replyNow) scheduleAgentReply(c._id);
  res.json({ ...c.toObject(), windowOpen: c.windowOpen() });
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
  Object.assign(customer, pick(req.body, ['name', 'email', 'phone', 'birthday', 'notes', 'tags']));
  for (const f of req.body?.setFacts || []) if (f?.key && f?.value) customer.setFact(f.key, f.value, 'agent');
  if (req.body?.removeFacts?.length) customer.facts = customer.facts.filter((f) => !req.body.removeFacts.includes(f.key));
  await customer.save();
  res.json(customer);
});

/* ---------- Products ---------- */

const PRODUCT_FIELDS = ['name', 'sku', 'description', 'price', 'stock', 'category', 'imageUrl', 'active'];

api.get('/products', async (req, res) => {
  res.json(await Product.find({ business: req.business._id }).sort({ name: 1 }));
});
api.post('/products', async (req, res) => {
  res.status(201).json(await Product.create({ ...pick(req.body, PRODUCT_FIELDS), business: req.business._id }));
});
api.patch('/products/:id', async (req, res) => {
  const p = await Product.findOneAndUpdate({ _id: req.params.id, business: req.business._id }, { $set: pick(req.body, PRODUCT_FIELDS) }, { new: true, runValidators: true });
  if (!p) throw new HttpError(404, 'Product not found');
  res.json(p);
});
api.delete('/products/:id', async (req, res) => {
  // Soft delete keeps old orders readable.
  const p = await Product.findOneAndUpdate({ _id: req.params.id, business: req.business._id }, { $set: { active: false } }, { new: true });
  if (!p) throw new HttpError(404, 'Product not found');
  res.json(p);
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
  const order = await createPaymentLink({
    business: req.business,
    customer: c.customer,
    conversation: c,
    items: req.body?.items,
    discountPercent: req.body?.discountPercent,
    note: req.body?.note,
    createdBy: 'agent',
  });
  let message = null;
  if (req.body?.send !== false) {
    const lines = order.items.map((i) => `${i.quantity} x ${i.name}`).join(', ');
    message = await sendOutbound({
      conversationId: c._id,
      sender: 'agent',
      agentId: req.userId,
      type: 'payment_link',
      text: `Here's your payment link for ${lines}: ${order.paymentUrl}`,
    });
  }
  res.status(201).json({ order, message });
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
