// Demo mode: an in-memory fake backend so the UI can be explored without the server.
// Enabled by opening the app with ?demo (see api.js). Data resets on page refresh.

const now = Date.now();
const ago = (min) => new Date(now - min * 60000).toISOString();
let seq = 1000;
const id = (p) => `${p}_${++seq}`;
const clone = (x) => structuredClone(x);
const day = (offset) => {
  const d = new Date(now - offset * 86400000);
  return d.toISOString().slice(0, 10);
};

const db = {
  businesses: [{ _id: 'biz_1', name: "Ada's Closet", ownerId: 'user_demo' }],
  business: {
    _id: 'biz_1',
    name: "Ada's Closet",
    agent: {
      enabled: true,
      displayName: 'Ada',
      persona: 'Warm, upbeat and helpful. Uses light Nigerian English, never pushy.',
      instructions: 'Delivery: Lagos 1-2 days (₦3,000), other states 3-5 days (₦5,000).\nNo refunds on sale items. Exchanges within 7 days.\nOpening hours: Mon-Sat 9am-6pm.',
      maxDiscountPercent: 10,
      handoffKeywords: ['refund', 'manager', 'complaint'],
    },
    channels: {
      whatsapp: { enabled: true, phoneNumberId: '109876543210', businessAccountId: '204060801234', displayPhone: '+234 801 234 5678', hasToken: true },
      instagram: { enabled: true, igUserId: '17841400000000', username: 'adascloset.ng', hasToken: true },
    },
    paystack: { hasKey: true, callbackUrl: '' },
    plan: { id: 'growth', status: 'trialing', trialEndsAt: new Date(now + 9 * 86400000).toISOString() },
  },
  products: [
    { _id: 'p1', name: 'Ankara Wrap Dress', price: 18500, stock: 12, category: 'Dresses', sku: 'ANK-WD', description: 'Midi wrap dress in bold Ankara print. Sizes 8-18.', active: true },
    { _id: 'p2', name: 'Adire Two-Piece Set', price: 24000, stock: 6, category: 'Sets', sku: 'ADR-2P', description: 'Hand-dyed adire top and wide-leg trousers.', active: true },
    { _id: 'p3', name: 'Beaded Clutch', price: 9500, stock: 20, category: 'Accessories', sku: 'BD-CL', description: 'Handmade beaded evening clutch, gold or coral.', active: true },
    { _id: 'p4', name: 'Aso-Oke Gele', price: 15000, stock: null, category: 'Accessories', sku: 'ASO-GL', description: 'Pre-tied aso-oke gele, made to order.', active: true },
    { _id: 'p5', name: 'Linen Kaftan (Men)', price: 21000, stock: 0, category: 'Menswear', sku: 'LN-KF', description: 'Breathable linen kaftan, S-XXL.', active: false },
  ],
  customers: [
    { _id: 'c1', name: 'Chiamaka Obi', phone: '+2348031112222', identities: { whatsapp: '2348031112222' }, totalSpent: 52000, ordersCount: 3, lastSeenAt: ago(3), birthday: '14 Mar', notes: 'Prefers delivery after 4pm.', facts: [{ key: 'dress_size', value: '12' }, { key: 'city', value: 'Lekki, Lagos' }, { key: 'favourite_colour', value: 'Emerald' }] },
    { _id: 'c2', name: 'Tunde Bakare', phone: '+2348095553333', identities: { whatsapp: '2348095553333' }, totalSpent: 0, ordersCount: 0, lastSeenAt: ago(18), notes: '', facts: [{ key: 'city', value: 'Ibadan' }] },
    { _id: 'c3', name: 'zainab.styles', phone: '', identities: { instagram: '9988776655' }, totalSpent: 24000, ordersCount: 1, lastSeenAt: ago(42), notes: '', facts: [{ key: 'occasion', value: 'Wedding guest, Dec 20' }] },
    { _id: 'c4', name: 'Ifeoma N.', phone: '+2348127778888', identities: { whatsapp: '2348127778888', instagram: '1122334455' }, totalSpent: 9500, ordersCount: 1, lastSeenAt: ago(160), notes: 'Asked about a refund on a sale item.', facts: [] },
    { _id: 'c5', name: 'Kemi Adeyemi', phone: '+2347064449999', identities: { whatsapp: '2347064449999' }, totalSpent: 37500, ordersCount: 2, lastSeenAt: ago(1500), notes: '', facts: [{ key: 'dress_size', value: '10' }] },
    { _id: 'c6', name: 'dayo.fits', phone: '', identities: { instagram: '5566778899' }, totalSpent: 0, ordersCount: 0, lastSeenAt: ago(3000), notes: '', facts: [] },
  ],
  conversations: [
    { _id: 'v1', channel: 'whatsapp', customerId: 'c1', mode: 'ai', unread: 2 },
    { _id: 'v2', channel: 'whatsapp', customerId: 'c2', mode: 'ai', unread: 0 },
    { _id: 'v3', channel: 'instagram', customerId: 'c3', mode: 'ai', unread: 1 },
    { _id: 'v4', channel: 'whatsapp', customerId: 'c4', mode: 'human', unread: 1, handoffReason: 'Customer mentioned "refund"' },
    { _id: 'v5', channel: 'whatsapp', customerId: 'c5', mode: 'closed', unread: 0 },
    { _id: 'v6', channel: 'instagram', customerId: 'c6', mode: 'ai', unread: 0, igExpired: true },
  ],
  messages: {
    v1: [
      ['in', 'customer', 'Hi! Is the Ankara wrap dress still available in size 12?', 9],
      ['out', 'ai', "Hi Chiamaka! Yes, we have the Ankara Wrap Dress in size 12. It's ₦18,500. Would you like the emerald or the orange print?", 8],
      ['in', 'customer', 'Emerald please. And how much is delivery to Lekki?', 6],
      ['out', 'ai', 'Great choice! Delivery within Lagos is ₦3,000 and takes 1-2 days. Shall I send you a payment link?', 5],
      ['in', 'customer', 'Yes please', 4],
      ['sys', 'system', 'Payment link created by AI · ₦18,500', 4],
      ['out', 'ai', 'Here you go: https://checkout.paystack.com/demo-cls-8f2kq1 — once paid, we dispatch same day!', 4],
      ['in', 'customer', 'Paying now', 3],
    ],
    v2: [
      ['in', 'customer', 'Good afternoon, do you deliver to Ibadan?', 22],
      ['out', 'ai', 'Good afternoon Tunde! Yes, we do. Delivery outside Lagos is ₦5,000 and takes 3-5 days. What are you shopping for today?', 21],
      ['in', 'customer', 'Something for my wife. Her birthday is next week', 18],
      ['out', 'ai', "Lovely! Our Adire Two-Piece Set (₦24,000) and Beaded Clutch (₦9,500) are popular gifts. Do you know her size?", 18],
    ],
    v3: [
      ['in', 'customer', 'Hey, saw the gele on your page. Can you make it in wine colour?', 50],
      ['out', 'ai', 'Hi Zainab! Yes, our Aso-Oke Gele is made to order, so wine is no problem. It takes about 5 days. Is this for the wedding on Dec 20?', 49],
      ['in', 'customer', 'Yes! Can I get a discount if I buy 2?', 42],
    ],
    v4: [
      ['in', 'customer', 'The clutch I bought last week has a broken clasp', 175],
      ['out', 'ai', "I'm so sorry about that, Ifeoma! Could you send a photo of the clasp?", 174],
      ['in', 'customer', 'I want a refund please', 160],
      ['sys', 'system', 'Handed to a human: customer mentioned "refund"', 160],
    ],
    v5: [
      ['in', 'customer', 'Received the dress, it fits perfectly! Thank you', 1505],
      ['out', 'human', 'So glad you love it, Kemi! Tag us when you wear it.', 1500],
      ['sys', 'system', 'Conversation closed', 1500],
    ],
    v6: [
      ['in', 'customer', 'How much is the kaftan?', 3010],
      ['out', 'ai', "Hi! The Linen Kaftan is currently out of stock, but I can let you know when it's back. Want me to?", 3005],
    ],
  },
  orders: [
    { _id: 'o1', paymentReference: 'CLS-8F2KQ1', conversation: 'v1', customerId: 'c1', items: [{ name: 'Ankara Wrap Dress', quantity: 1 }], total: 18500, currency: 'NGN', status: 'pending_payment', createdBy: 'ai', createdAt: ago(4) },
    { _id: 'o2', paymentReference: 'CLS-7D1MZ8', conversation: 'v3', customerId: 'c3', items: [{ name: 'Adire Two-Piece Set', quantity: 1 }], total: 24000, currency: 'NGN', status: 'paid', createdBy: 'ai', createdAt: ago(1440) },
    { _id: 'o3', paymentReference: 'CLS-5B9XW2', conversation: 'v1', customerId: 'c1', items: [{ name: 'Beaded Clutch', quantity: 2 }], total: 19000, currency: 'NGN', status: 'fulfilled', createdBy: 'ai', createdAt: ago(4320) },
    { _id: 'o4', paymentReference: 'CLS-3A6PL4', conversation: 'v5', customerId: 'c5', items: [{ name: 'Ankara Wrap Dress', quantity: 1 }, { name: 'Aso-Oke Gele', quantity: 1 }], total: 33500, currency: 'NGN', status: 'paid', createdBy: 'human', createdAt: ago(2880) },
    { _id: 'o5', paymentReference: 'CLS-2C4TR7', conversation: 'v4', customerId: 'c4', items: [{ name: 'Beaded Clutch', quantity: 1 }], total: 9500, currency: 'NGN', status: 'paid', createdBy: 'ai', createdAt: ago(10080) },
    { _id: 'o6', paymentReference: 'CLS-1E8NV5', conversation: 'v2', customerId: 'c2', items: [{ name: 'Adire Two-Piece Set', quantity: 1 }], total: 24000, currency: 'NGN', status: 'failed', createdBy: 'ai', createdAt: ago(5000) },
  ],
  briefs: [
    {
      _id: 'b1',
      date: day(1),
      summary:
        "Yesterday brought in ₦57,500 from 2 paid orders — your best Tuesday this month. The Adire Two-Piece Set is moving fast (only 6 left), so consider restocking before the weekend.\n\nOne thing needs you: Ifeoma is asking for a refund on a clutch with a broken clasp. The AI handed it over because sale items aren't refundable — a quick exchange offer could keep her happy.",
      stats: { revenue: 57500, ordersPaid: 2, conversionRate: 67, pendingPayments: { value: 18500, count: 1 }, conversations: 14, channels: { whatsapp: 10, instagram: 4 }, aiReplies: 41, humanReplies: 3, waitingForHuman: 1, newCustomers: 4, topProducts: [{ name: 'Adire Two-Piece Set', quantity: 1, revenue: 24000 }, { name: 'Ankara Wrap Dress', quantity: 1, revenue: 18500 }, { name: 'Aso-Oke Gele', quantity: 1, revenue: 15000 }] },
    },
    {
      _id: 'b2',
      date: day(2),
      summary: 'A quieter Monday: ₦19,000 from one order (2 beaded clutches). The AI handled all 9 conversations without needing you.',
      stats: { revenue: 19000, ordersPaid: 1, conversionRate: 50, pendingPayments: { value: 24000, count: 1 }, conversations: 9, channels: { whatsapp: 7, instagram: 2 }, aiReplies: 26, humanReplies: 0, waitingForHuman: 0, newCustomers: 2, topProducts: [{ name: 'Beaded Clutch', quantity: 2, revenue: 19000 }] },
    },
    {
      _id: 'b3',
      date: day(3),
      summary: 'Sunday was slow, as usual — no paid orders, but 5 people asked about the Aso-Oke Gele for December weddings.',
      stats: { revenue: 0, ordersPaid: 0, conversionRate: null, pendingPayments: { value: 0, count: 0 }, conversations: 5, channels: { whatsapp: 3, instagram: 2 }, aiReplies: 12, humanReplies: 0, waitingForHuman: 0, newCustomers: 3, topProducts: [] },
    },
  ],
};

// Every order gets a Paystack-style checkout URL (the real API stores this as paymentUrl).
const payUrl = (ref) => `https://checkout.paystack.com/demo-${ref.toLowerCase()}`;
for (const o of db.orders) {
  o.paymentUrl = payUrl(o.paymentReference);
  // Match the real Order model: unit prices, subtotal, discount, paidAt.
  for (const it of o.items) it.unitPrice ??= db.products.find((p) => p.name === it.name)?.price ?? 0;
  o.subtotal = o.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  o.discount = Math.max(0, o.subtotal - o.total);
  if (o.status === 'paid' || o.status === 'fulfilled') o.paidAt = new Date(new Date(o.createdAt).getTime() + 20 * 60000).toISOString();
  if (o.createdBy === 'human') o.createdBy = 'agent';
}

// Turn compact message tuples into message objects.
for (const [cid, list] of Object.entries(db.messages)) {
  db.messages[cid] = list.map(([dir, sender, text, min]) => ({
    _id: id('m'),
    direction: dir === 'in' ? 'inbound' : dir === 'out' ? 'outbound' : 'system',
    sender,
    text,
    // Older outbound messages have been read; Tunde hasn't opened the latest reply yet (below).
    status: dir === 'in' ? 'received' : 'read',
    createdAt: ago(min),
    updatedAt: dir === 'out' ? ago(Math.max(min - 1, 0)) : ago(min),
  }));
}
db.messages.v2.at(-1).status = 'delivered';

const customer = (cid) => db.customers.find((c) => c._id === cid);
const convView = (v) => {
  const msgs = db.messages[v._id] || [];
  const last = msgs.at(-1);
  const lastIn = msgs.filter((m) => m.direction === 'inbound').at(-1);
  return { ...v, customer: customer(v.customerId), lastMessageAt: last?.createdAt, lastInboundAt: lastIn?.createdAt, lastMessagePreview: last?.text || '' };
};
const orderView = (o) => ({ ...o, customer: customer(o.customerId) });
const pushMsg = (cid, direction, sender, text) => {
  const at = new Date().toISOString();
  const m = { _id: id('m'), direction, sender, text, status: direction === 'inbound' ? 'received' : 'sent', createdAt: at, updatedAt: at };
  (db.messages[cid] ||= []).push(m);
  // WhatsApp reports delivery and read receipts a moment later; Instagram doesn't.
  const conv = db.conversations.find((c) => c._id === cid);
  if (direction === 'outbound' && conv?.channel === 'whatsapp') {
    setTimeout(() => Object.assign(m, { status: 'delivered', updatedAt: new Date().toISOString() }), 1500);
    setTimeout(() => Object.assign(m, { status: 'read', updatedAt: new Date().toISOString() }), 5000);
  }
  return m;
};
const notFound = () => {
  const e = new Error('Not found (demo)');
  e.status = 404;
  throw e;
};

const routes = [
  // Demo-only fields: `user` and `business.plan` don't exist on the real server yet (see shell step 2).
  ['GET', /^\/me$/, () => ({ userId: 'user_demo', user: { name: 'Amaka Eze', email: 'amaka@adascloset.ng', role: 'owner' }, businesses: db.businesses })],
  ['POST', /^\/businesses$/, (_, b) => {
    const biz = { _id: id('biz'), name: b.name };
    db.businesses.push(biz);
    db.business.name = b.name;
    return biz;
  }],

  ['GET', /^\/conversations$/, (_, __, q) => {
    const term = (q.get('q') || '').toLowerCase();
    return db.conversations
      .map(convView)
      .filter((c) => (!q.get('mode') || c.mode === q.get('mode')) && (!q.get('channel') || c.channel === q.get('channel')))
      .filter((c) => !term || `${c.customer?.name} ${c.customer?.phone} ${c.lastMessagePreview}`.toLowerCase().includes(term))
      .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));
  }],
  ['GET', /^\/conversations\/([^/]+)$/, ([cid]) => {
    const v = db.conversations.find((c) => c._id === cid) || notFound();
    return {
      conversation: convView(v),
      messages: db.messages[cid] || [],
      orders: db.orders.filter((o) => o.customerId === v.customerId),
      canReply: !v.igExpired,
      replyBlockedReason: v.igExpired ? "It's been more than 7 days since this customer last messaged on Instagram, so Meta doesn't allow a reply until they message again." : null,
      humanAgentTag: false,
    };
  }],
  ['POST', /^\/conversations\/([^/]+)\/read$/, ([cid]) => {
    const v = db.conversations.find((c) => c._id === cid);
    if (v) v.unread = 0;
    return { ok: true };
  }],
  ['POST', /^\/conversations\/([^/]+)\/messages$/, async ([cid], b) => {
    await new Promise((r) => setTimeout(r, 600)); // a little latency so optimistic sending is visible
    const v = db.conversations.find((c) => c._id === cid) || notFound();
    v.mode = 'human';
    return pushMsg(cid, 'outbound', 'human', b.text);
  }],
  ['POST', /^\/conversations\/([^/]+)\/mode$/, ([cid], b) => {
    const v = db.conversations.find((c) => c._id === cid) || notFound();
    v.mode = b.mode;
    if (b.mode !== 'human') v.handoffReason = undefined;
    if (b.mode === 'closed') pushMsg(cid, 'system', 'system', 'Conversation closed');
    if (b.mode === 'ai' && b.replyNow) pushMsg(cid, 'outbound', 'ai', "Thanks for your patience! I'm back to help. What else can I do for you?");
    return { ok: true };
  }],
  ['POST', /^\/conversations\/([^/]+)\/payment-link$/, ([cid], b) => {
    const v = db.conversations.find((c) => c._id === cid) || notFound();
    const items = b.items.map((i) => {
      const p = db.products.find((x) => x._id === i.productId);
      return { name: p.name, quantity: i.quantity, unitPrice: p.price };
    });
    const total = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const ref = `CLS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const order = { _id: id('o'), paymentReference: ref, paymentUrl: payUrl(ref), conversation: cid, customerId: v.customerId, items, subtotal: total, discount: 0, total, currency: 'NGN', status: 'pending_payment', createdBy: 'agent', createdAt: new Date().toISOString() };
    db.orders.unshift(order);
    pushMsg(cid, 'outbound', 'human', `Here's your payment link: ${order.paymentUrl}`);
    return { ok: true };
  }],

  ['POST', /^\/dev\/simulate$/, (_, b) => {
    let c = db.customers.find((x) => x.phone === b.from || Object.values(x.identities || {}).includes(b.from));
    if (!c) {
      c = { _id: id('c'), name: b.name, phone: b.channel === 'whatsapp' ? b.from : '', identities: { [b.channel]: b.from }, totalSpent: 0, ordersCount: 0, lastSeenAt: new Date().toISOString(), notes: '', facts: [] };
      db.customers.unshift(c);
    }
    let v = db.conversations.find((x) => x.customerId === c._id && x.channel === b.channel);
    if (!v) {
      v = { _id: id('v'), channel: b.channel, customerId: c._id, mode: 'ai', unread: 0 };
      db.conversations.unshift(v);
    }
    const m = pushMsg(v._id, 'inbound', 'customer', b.text);
    m.meta = { simulated: true };
    v.unread += 1;
    // Ada "thinks" for a moment so the typing indicator is visible.
    if (v.mode === 'ai' && db.business.agent.enabled) {
      const convId = v._id;
      setTimeout(() => {
        const still = db.conversations.find((x) => x._id === convId);
        if (still?.mode === 'ai') pushMsg(convId, 'outbound', 'ai', `Hi ${c.name?.split(' ')[0] || 'there'}! Thanks for reaching out to ${db.business.name}. (This is a demo reply.)`);
      }, 2500);
    }
    return { conversationId: v._id };
  }],

  ['GET', /^\/customers$/, (_, __, q) => {
    const term = (q.get('q') || '').toLowerCase();
    return db.customers.filter((c) => !term || `${c.name} ${c.phone} ${c.facts.map((f) => f.value).join(' ')}`.toLowerCase().includes(term));
  }],
  ['PATCH', /^\/customers\/([^/]+)$/, ([cid], b) => {
    const c = customer(cid) || notFound();
    if (b.notes !== undefined) c.notes = b.notes;
    if (b.removeFacts) c.facts = c.facts.filter((f) => !b.removeFacts.includes(f.key));
    for (const f of b.setFacts || []) {
      const key = f.key.trim().replace(/\s+/g, '_');
      c.facts = [...c.facts.filter((x) => x.key !== key), { key, value: f.value }];
    }
    return c;
  }],

  ['GET', /^\/products$/, () => db.products],
  ['POST', /^\/products$/, (_, b) => {
    const p = { ...b, _id: id('p') };
    db.products.push(p);
    return p;
  }],
  ['PATCH', /^\/products\/([^/]+)$/, ([pid], b) => {
    const p = db.products.find((x) => x._id === pid) || notFound();
    Object.assign(p, b, { _id: pid });
    return p;
  }],

  ['GET', /^\/orders$/, (_, __, q) => db.orders.filter((o) => !q.get('status') || o.status === q.get('status')).map(orderView)],

  ['GET', /^\/briefs$/, () => db.briefs],
  ['POST', /^\/briefs\/generate$/, async () => {
    await new Promise((r) => setTimeout(r, 1200));
    const b = clone(db.briefs[0]);
    b._id = id('b');
    b.summary = `(Regenerated just now) ${b.summary}`;
    db.briefs[0] = b;
    return b;
  }],

  ['GET', /^\/business$/, () => db.business],
  ['PATCH', /^\/business$/, (_, b) => {
    const biz = db.business;
    if (b.name) {
      biz.name = b.name;
      db.businesses[0].name = b.name;
    }
    Object.assign(biz.agent, b.agent);
    for (const ch of ['whatsapp', 'instagram']) {
      const { accessToken, ...rest } = b.channels?.[ch] || {};
      Object.assign(biz.channels[ch], rest, accessToken ? { hasToken: true } : {});
    }
    if (b.paystack) {
      biz.paystack.callbackUrl = b.paystack.callbackUrl;
      if (b.paystack.secretKey) biz.paystack.hasKey = true;
    }
    return biz;
  }],
];

/** Mock replacement for the real request(): same signature, same error shape. */
export async function mockRequest(path, { method = 'GET', body } = {}) {
  await new Promise((r) => setTimeout(r, 150)); // feel like a network
  const [pathname, search = ''] = path.split('?');
  const q = new URLSearchParams(search);
  for (const [m, re, handler] of routes) {
    const match = m === method && pathname.match(re);
    if (match) return clone(await handler(match.slice(1), body || {}, q));
  }
  notFound();
}
