import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.DEV_MODE = 'true';
process.env.DEV_AUTH_USER_ID = 'test_user';
process.env.ENABLE_SIMULATOR = 'true';
process.env.AGENT_DEBOUNCE_MS = '0';
process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
// Unsigned webhooks are allowed outside production; keep the local .env secrets out of the test run.
process.env.META_APP_SECRET = '';
process.env.INSTAGRAM_APP_SECRET = '';

const { createApp } = await import('../src/app.js');
const { Business, Brief, Conversation, Customer, Message, Order } = await import('../src/models/index.js');
const { todayPartsInTz } = await import('../src/services/campaigns.js');

let mongo;
let server;
let base;
const realFetch = globalThis.fetch;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs = 3000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > until) throw new Error('Timed out waiting for condition');
    await sleep(40);
  }
}

async function api(path, { method = 'GET', body, businessId } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(businessId ? { 'x-business-id': String(businessId) } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/** Intercept Meta Graph calls; everything else (our own API) goes to the real fetch. */
function installGraphStub({ templates = [] } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('https://graph.facebook.com')) {
      const parsed = new URL(u);
      const path = parsed.pathname.replace(/^\/v[\d.]+/, '');
      let body;
      try {
        body = init.body ? JSON.parse(init.body) : undefined;
      } catch {
        body = init.body;
      }
      calls.push({ method: init.method || 'GET', path, search: parsed.search, body, headers: init.headers || {} });
      if (path.endsWith('/message_templates')) return json({ data: templates });
      if (path.endsWith('/messages')) return json({ messages: [{ id: 'wamid.sent' }], success: true });
      return json({ success: true });
    }
    return realFetch(url, init);
  };
  return { calls, restore: () => (globalThis.fetch = realFetch) };
}

const whatsappWebhook = (phoneNumberId, id, text, from = '2348011111111') => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      changes: [
        {
          field: 'messages',
          value: {
            metadata: { phone_number_id: phoneNumberId },
            contacts: [{ wa_id: from, profile: { name: 'Chioma' } }],
            messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }],
          },
        },
      ],
    },
  ],
});

before(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongo.getUri());
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  globalThis.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  globalThis.fetch = realFetch;
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

test('API auth: business id header is respected and secrets never leak', async () => {
  const b = await Business.create({
    ownerId: 'test_user',
    name: 'Secret Shop',
    agent: { enabled: false },
    channels: { whatsapp: { enabled: true, phoneNumberId: 'PN1', accessToken: 'super-secret-token' } },
  });

  const ok = await api('/business', { businessId: b._id });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.name, 'Secret Shop');
  assert.equal(ok.data.channels.whatsapp.hasToken, true);
  assert.ok(!JSON.stringify(ok.data).includes('super-secret-token'));

  const other = await Business.create({ ownerId: 'someone_else', name: 'Other Shop' });
  const denied = await api('/business', { businessId: other._id });
  assert.equal(denied.status, 404);
});

test('Meta webhook stores an inbound WhatsApp message once and dedupes retries', async () => {
  const b = await Business.create({
    ownerId: 'test_user',
    name: 'WA Shop',
    agent: { enabled: false },
    channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-HOOK' } },
  });

  const body = whatsappWebhook('PN-HOOK', 'wamid.dup1', 'How much is the dress?');
  const post = () => fetch(`${base}/webhooks/meta`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  assert.equal((await post()).status, 200);
  await waitFor(async () => Message.countDocuments({ externalId: 'wamid.dup1' }));

  const first = await Message.findOne({ business: b._id, externalId: 'wamid.dup1' });
  assert.equal(first.text, 'How much is the dress?');
  assert.equal(first.direction, 'inbound');

  assert.equal((await post()).status, 200);
  await sleep(120);
  assert.equal(await Message.countDocuments({ business: b._id, externalId: 'wamid.dup1' }), 1);

  const customer = await Customer.findOne({ business: b._id });
  assert.equal(customer.name, 'Chioma');
  const conversation = await Conversation.findOne({ business: b._id, customer: customer._id });
  assert.equal(conversation.unread, 1);
  assert.ok(conversation.lastInboundAt);
});

test('Meta webhook: concurrent retries of one message store it once and count it unread once', async () => {
  await Message.init(); // make sure the unique { business, externalId } index is built
  const b = await Business.create({
    ownerId: 'test_user',
    name: 'Race WA Shop',
    agent: { enabled: false },
    channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-RACE-HOOK' } },
  });

  const body = JSON.stringify(whatsappWebhook('PN-RACE-HOOK', 'wamid.race1', 'Is the dress available?'));
  const responses = await Promise.all(
    Array.from({ length: 5 }, () => fetch(`${base}/webhooks/meta`, { method: 'POST', headers: { 'content-type': 'application/json' }, body }))
  );
  assert.ok(responses.every((r) => r.status === 200));

  await waitFor(async () => Message.countDocuments({ business: b._id, externalId: 'wamid.race1' }));
  await sleep(300); // let every copy finish processing
  assert.equal(await Message.countDocuments({ business: b._id, externalId: 'wamid.race1' }), 1);
  const conversation = await Conversation.findOne({ business: b._id });
  assert.equal(conversation.unread, 1);
});

test('Opening a long conversation returns its most recent 500 messages, oldest first', async () => {
  const b = await Business.create({ ownerId: 'test_user', name: 'Chatty Shop', agent: { enabled: false } });
  const customer = await Customer.create({ business: b._id, name: 'Ada', identities: { whatsapp: '2348011117777' } });
  const conversation = await Conversation.create({ business: b._id, customer: customer._id, channel: 'whatsapp', lastInboundAt: new Date() });
  const start = Date.now() - 1_000_000;
  await Message.insertMany(
    Array.from({ length: 505 }, (_, i) => ({
      business: b._id,
      conversation: conversation._id,
      direction: 'inbound',
      sender: 'customer',
      text: `msg ${i}`,
      status: 'received',
      createdAt: new Date(start + i * 1000),
    }))
  );

  const res = await api(`/conversations/${conversation._id}`, { businessId: b._id });
  assert.equal(res.status, 200);
  assert.equal(res.data.messages.length, 500);
  assert.equal(res.data.messages[0].text, 'msg 5'); // the 5 oldest are left out
  assert.equal(res.data.messages.at(-1).text, 'msg 504'); // the newest is included, last
});

test('Live SSE stream receives conversation events for the business', async () => {
  const b = await Business.create({
    ownerId: 'test_user',
    name: 'Stream Shop',
    agent: { enabled: false },
    channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-STREAM' } },
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${base}/api/events`, {
      headers: { accept: 'text/event-stream', 'x-business-id': String(b._id) },
      signal: controller.signal,
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const nextEvent = async (predicate) => {
      for (;;) {
        let cut;
        while ((cut = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const line = block.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          const event = JSON.parse(line.slice(5));
          if (predicate(event)) return event;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error('SSE stream ended early');
        buffer += decoder.decode(value, { stream: true });
      }
    };

    const ready = await nextEvent((e) => e.type === 'ready');
    assert.equal(ready.businessId, String(b._id));

    await fetch(`${base}/webhooks/meta`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(whatsappWebhook('PN-STREAM', 'wamid.sse1', 'hello')),
    });

    const event = await nextEvent((e) => e.type === 'conversation');
    assert.ok(event.id);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
});

test('Order follow-up route sends a reminder and records it on the order', async () => {
  const b = await Business.create({ ownerId: 'test_user', name: 'Shop', agent: { enabled: false, followUpsEnabled: true } });
  const customer = await Customer.create({ business: b._id, name: 'Ada', identities: { whatsapp: '2348011112222' } });
  const conversation = await Conversation.create({ business: b._id, customer: customer._id, channel: 'whatsapp', mode: 'ai', lastInboundAt: new Date() });
  const order = await Order.create({
    business: b._id,
    customer: customer._id,
    conversation: conversation._id,
    items: [{ name: 'Ankara Wrap Dress', unitPrice: 18500, quantity: 1 }],
    total: 18500,
    currency: 'NGN',
    paymentReference: 'CLS-REMIND-1',
    paymentUrl: 'https://checkout.example/remind-1',
    status: 'pending_payment',
  });

  const res = await api(`/orders/${order._id}/follow-up`, { method: 'POST', businessId: b._id });
  assert.equal(res.status, 201);
  assert.equal(res.data.message.type, 'payment_reminder');
  assert.equal(res.data.message.status, 'sent');
  assert.match(res.data.message.text, /https:\/\/checkout\.example\/remind-1/);
  assert.equal(res.data.order.followUpsSent, 1);
  assert.ok(res.data.order.lastFollowUpAt);

  const notes = await Message.find({ conversation: conversation._id, type: 'note' });
  assert.ok(notes.some((m) => /Follow-up sent for unpaid order CLS-REMIND-1/.test(m.text)));
});

test('WhatsApp template routes: list approved templates and send one', async () => {
  const graph = installGraphStub({
    templates: [
      { name: 'order_ready', status: 'APPROVED', language: 'en_US', category: 'UTILITY', components: [{ type: 'BODY', text: 'Hi {{1}}, ready!' }] },
      { name: 'draft', status: 'PENDING', language: 'en_US', category: 'UTILITY', components: [{ type: 'BODY', text: 'No' }] },
    ],
  });
  try {
    const b = await Business.create({
      ownerId: 'test_user',
      name: 'Template Shop',
      agent: { enabled: false },
      channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-T', businessAccountId: 'WABA1', accessToken: 'tok' } },
    });
    const customer = await Customer.create({ business: b._id, name: 'Ada', identities: { whatsapp: '2348011113333' } });
    const conversation = await Conversation.create({ business: b._id, customer: customer._id, channel: 'whatsapp', mode: 'ai', lastInboundAt: new Date(Date.now() - 48 * 3600e3) });

    const list = await api('/channels/whatsapp/templates', { businessId: b._id });
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.data.templates.map((t) => [t.name, t.variables]),
      [['order_ready', 1]]
    );

    const sent = await api(`/conversations/${conversation._id}/template`, {
      method: 'POST',
      businessId: b._id,
      body: { name: 'order_ready', language: 'en_US', bodyParams: ['Ada'], body: 'Hi Ada, ready!' },
    });
    assert.equal(sent.status, 201);
    assert.equal(sent.data.type, 'template');
    assert.equal(sent.data.status, 'sent');
    assert.equal(sent.data.externalId, 'wamid.sent');

    const post = graph.calls.find((c) => c.method === 'POST' && c.path === '/PN-T/messages');
    assert.equal(post.body.type, 'template');
    assert.equal(post.body.template.name, 'order_ready');
    assert.equal(post.body.template.language.code, 'en_US');
    assert.deepEqual(post.body.template.components, [{ type: 'body', parameters: [{ type: 'text', text: 'Ada' }] }]);

    const ig = await Conversation.create({ business: b._id, customer: customer._id, channel: 'instagram', mode: 'ai' });
    const bad = await api(`/conversations/${ig._id}/template`, { method: 'POST', businessId: b._id, body: { name: 'order_ready' } });
    assert.equal(bad.status, 400);
  } finally {
    graph.restore();
  }
});

test('Money Brief WhatsApp route sends the saved brief with an approved template', async () => {
  const graph = installGraphStub();
  try {
    const b = await Business.create({
      ownerId: 'test_user',
      name: 'Ada Bags',
      ownerWhatsApp: '+234 801 234 5678',
      briefTemplateName: 'my_brief',
      agent: { enabled: false },
      channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-B', accessToken: 'tok' } },
    });
    const brief = await Brief.create({ business: b._id, date: '2026-03-14', summary: 'Good day: ₦10,000', stats: {} });

    const res = await api(`/briefs/${brief._id}/whatsapp`, { method: 'POST', businessId: b._id });
    assert.equal(res.status, 200);
    assert.equal(res.data.sent, true);

    const post = graph.calls.find((c) => c.method === 'POST' && c.path === '/PN-B/messages');
    assert.equal(post.body.to, '2348012345678');
    assert.equal(post.body.template.name, 'my_brief');
    assert.deepEqual(post.body.template.components[0].parameters.map((p) => p.text), ['Ada Bags', '2026-03-14', 'Good day: ₦10,000']);

    await Business.updateOne({ _id: b._id }, { $set: { ownerWhatsApp: '' } });
    const missing = await api(`/briefs/${brief._id}/whatsapp`, { method: 'POST', businessId: b._id });
    assert.equal(missing.status, 400);
  } finally {
    graph.restore();
  }
});

test('Birthday campaign route greets matching customers once per year', async () => {
  const graph = installGraphStub();
  try {
    const b = await Business.create({
      ownerId: 'test_user',
      name: 'Birthday Shop',
      agent: { enabled: false, birthdayEnabled: true, birthdayTemplate: 'birthday_greeting' },
      channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-BD', accessToken: 'tok' } },
    });
    const today = todayPartsInTz(new Date(), 'Africa/Lagos');
    const birthday = `${String(today.month).padStart(2, '0')}-${String(today.day).padStart(2, '0')}`;
    const customer = await Customer.create({ business: b._id, name: 'Chioma Obi', birthday, identities: { whatsapp: '2348011114444' } });
    await Customer.create({ business: b._id, name: 'Not Today', birthday: '01-01', identities: { whatsapp: '2348011115555' } });

    const first = await api('/campaigns/birthday/run', { method: 'POST', businessId: b._id });
    assert.equal(first.status, 200);
    assert.equal(first.data.sent, 1);

    const updated = await Customer.findById(customer._id);
    assert.equal(updated.lastBirthdayGreetedYear, today.year);
    const message = await Message.findOne({ business: b._id, type: 'template' });
    assert.ok(message);
    assert.match(message.text, /Happy birthday/);
    const post = graph.calls.find((c) => c.method === 'POST' && c.path === '/PN-BD/messages');
    assert.equal(post.body.template.name, 'birthday_greeting');
    assert.deepEqual(post.body.template.components[0].parameters.map((p) => p.text), ['Chioma']);

    const second = await api('/campaigns/birthday/run', { method: 'POST', businessId: b._id });
    assert.equal(second.status, 200);
    assert.equal(second.data.sent, 0);
  } finally {
    graph.restore();
  }
});

const postMeta = (body) =>
  fetch(`${base}/webhooks/meta`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('Webhooks are saved before the 200 and marked done once processed', async () => {
  const { WebhookEvent } = await import('../src/models/index.js');
  const b = await Business.create({ ownerId: 'test_user', name: 'Inbox Shop', agent: { enabled: false }, channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-SAVE' } } });

  assert.equal((await postMeta(whatsappWebhook('PN-SAVE', 'wamid.save1', 'Saved first'))).status, 200);
  const event = await waitFor(async () => {
    const e = await WebhookEvent.findOne({ source: 'meta' });
    return e?.status === 'done' ? e : null;
  });
  assert.equal(event.attempts, 1);
  assert.ok(event.expireAt > new Date(), 'finished events expire later');
  assert.equal(await Message.countDocuments({ business: b._id, externalId: 'wamid.save1' }), 1);
});

test('Webhooks answer 500 (so the platform retries) when they cannot be saved', async () => {
  const { WebhookEvent } = await import('../src/models/index.js');
  await Business.create({ ownerId: 'test_user', name: 'Down Shop', agent: { enabled: false }, channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-DOWN' } } });
  const original = WebhookEvent.create;
  const quiet = console.error;
  WebhookEvent.create = async () => {
    throw new Error('database unavailable');
  };
  console.error = () => {};
  try {
    assert.equal((await postMeta(whatsappWebhook('PN-DOWN', 'wamid.down1', 'Lost?'))).status, 500);
  } finally {
    WebhookEvent.create = original;
    console.error = quiet;
  }
  await sleep(100);
  assert.equal(await Message.countDocuments({ externalId: 'wamid.down1' }), 0);
});

test('Webhook retries recover events left pending or stuck by a crash, and give up after 5 attempts', async () => {
  const { WebhookEvent } = await import('../src/models/index.js');
  const { retryPendingWebhooks, registerWebhookHandler, MAX_WEBHOOK_ATTEMPTS } = await import('../src/services/webhookInbox.js');
  const { processTikTokEvent } = await import('../src/routes/webhooks.js');
  const b = await Business.create({ ownerId: 'test_user', name: 'Recover Shop', agent: { enabled: false }, channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-REC' } } });

  // Saved but never processed (crash before processing), and claimed by a server that died mid-way.
  await WebhookEvent.create({ source: 'meta', body: whatsappWebhook('PN-REC', 'wamid.rec1', 'left pending') });
  await WebhookEvent.create({ source: 'meta', body: whatsappWebhook('PN-REC', 'wamid.rec2', 'stuck'), status: 'processing', attempts: 1, claimedAt: new Date() });

  const later = Date.now() + 10 * 60_000; // past both the pending and the stuck thresholds
  assert.deepEqual(await retryPendingWebhooks({ now: later }), { retried: 2, done: 2, failed: 0 });
  assert.equal(await Message.countDocuments({ business: b._id, externalId: { $in: ['wamid.rec1', 'wamid.rec2'] } }), 2);
  assert.equal(await WebhookEvent.countDocuments({ status: 'done' }), 2);

  // Re-running finds nothing left to do.
  assert.deepEqual(await retryPendingWebhooks({ now: later }), { retried: 0, done: 0, failed: 0 });

  // A handler that keeps failing: retried until the limit, then marked failed with the error.
  const quiet = console.error;
  console.error = () => {};
  registerWebhookHandler('tiktok', async () => {
    throw new Error('handler broke');
  });
  try {
    const bad = await WebhookEvent.create({ source: 'tiktok', body: { event: 'im_receive_msg' } });
    for (let i = 1; i <= MAX_WEBHOOK_ATTEMPTS + 1; i++) await retryPendingWebhooks({ now: Date.now() + i * 10 * 60_000 });
    const failed = await WebhookEvent.findById(bad._id);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.attempts, MAX_WEBHOOK_ATTEMPTS);
    assert.equal(failed.lastError, 'handler broke');
  } finally {
    registerWebhookHandler('tiktok', (body) => processTikTokEvent(body));
    console.error = quiet;
  }
});

test('Paystack webhook goes through the saved inbox and marks the order paid', async () => {
  const crypto = await import('node:crypto');
  const { WebhookEvent } = await import('../src/models/index.js');
  const b = await Business.create({ ownerId: 'test_user', name: 'Pay Shop', agent: { enabled: false }, paystack: { secretKey: 'sk_test_inbox' } });
  const customer = await Customer.create({ business: b._id, name: 'Ada', identities: { whatsapp: '2348011118888' } });
  await Order.create({ business: b._id, customer: customer._id, items: [{ name: 'Dress', unitPrice: 1000, quantity: 1 }], total: 1000, paymentReference: 'CLS-INBOX-1', status: 'pending_payment' });

  const verifyCalls = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.paystack.co/transaction/verify/')) {
      verifyCalls.push(String(url));
      return json({ status: true, data: { status: 'success', amount: 100_000, reference: 'CLS-INBOX-1' } });
    }
    return realFetch(url, init);
  };
  try {
    const raw = JSON.stringify({ event: 'charge.success', data: { reference: 'CLS-INBOX-1' } });
    const signature = crypto.createHmac('sha512', 'sk_test_inbox').update(raw).digest('hex');
    const res = await fetch(`${base}/webhooks/paystack`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-paystack-signature': signature }, body: raw });
    assert.equal(res.status, 200);

    const order = await waitFor(async () => {
      const o = await Order.findOne({ paymentReference: 'CLS-INBOX-1' });
      return o?.status === 'paid' ? o : null;
    });
    assert.ok(order.paidAt);
    assert.equal(verifyCalls.length, 1, 'confirmed with Paystack before trusting the webhook');
    await waitFor(async () => (await WebhookEvent.findOne({ source: 'paystack' }))?.status === 'done');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('markOrderPaid: concurrent calls (webhook retries, double clicks) settle the order exactly once', async () => {
  const { Product } = await import('../src/models/index.js');
  const { markOrderPaid } = await import('../src/services/orders.js');
  const graph = installGraphStub();
  try {
    const b = await Business.create({
      ownerId: 'test_user',
      name: 'Race Shop',
      agent: { enabled: false },
      channels: { whatsapp: { enabled: true, phoneNumberId: 'PN-RACE', accessToken: 'tok' } },
    });
    const customer = await Customer.create({ business: b._id, name: 'Ada', identities: { whatsapp: '2348011116666' } });
    const conversation = await Conversation.create({ business: b._id, customer: customer._id, channel: 'whatsapp', mode: 'ai', lastInboundAt: new Date() });
    const product = await Product.create({ business: b._id, name: 'Ankara Wrap Dress', price: 18500, stock: 10 });
    await Order.create({
      business: b._id,
      customer: customer._id,
      conversation: conversation._id,
      items: [{ product: product._id, name: product.name, unitPrice: 18500, quantity: 2 }],
      total: 37000,
      currency: 'NGN',
      paymentReference: 'CLS-RACE-1',
      status: 'pending_payment',
    });

    const results = await Promise.all(Array.from({ length: 5 }, () => markOrderPaid('CLS-RACE-1', { paidAmountMinor: 3_700_000 })));
    assert.ok(results.every((o) => o?.status === 'paid'));

    const order = await Order.findOne({ paymentReference: 'CLS-RACE-1' });
    assert.equal(order.status, 'paid');
    const updatedCustomer = await Customer.findById(customer._id);
    assert.equal(updatedCustomer.totalSpent, 37000);
    assert.equal(updatedCustomer.ordersCount, 1);
    assert.equal((await Product.findById(product._id)).stock, 8);

    const notes = await Message.find({ conversation: conversation._id, type: 'note', text: /Payment received/ });
    assert.equal(notes.length, 1);
    assert.equal(await Message.countDocuments({ conversation: conversation._id, type: 'payment_confirmation' }), 1);
    assert.equal(graph.calls.filter((c) => c.method === 'POST' && c.path === '/PN-RACE/messages').length, 1);
  } finally {
    graph.restore();
  }
});
