import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.LOG_LEVEL = 'silent';
process.env.META_APP_SECRET = 'meta_secret';
process.env.META_VERIFY_TOKEN = 'verify_me';
process.env.AGENT_DEBOUNCE_MS = '0';
process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.TIKTOK_APP_ID = 'tt_app';
process.env.TIKTOK_APP_SECRET = 'tt_secret';
// Pin the public URL so a developer's .env (e.g. a tunnel URL) can't change expected links.
process.env.PUBLIC_URL = 'http://localhost:4000';

const { parseWhatsAppWebhook, sendWhatsAppImage, downloadWhatsAppMedia } =
  await import('../src/services/channels/whatsapp.js');
const { parseInstagramWebhook, sendInstagramImage } = await import('../src/services/channels/instagram.js');
const { verifyMetaSignature } = await import('../src/services/channels/graph.js');
const { verifyPaystackSignature } = await import('../src/services/paystack.js');
const { toClaudeMessages, buildSystemPrompt, describeDeliveryZones, TOOLS } = await import('../src/services/agent.js');
const { zoneUpdate } = await import('../src/routes/api.js');
const { encryptSecret, decryptSecret, randomPin } = await import('../src/utils/crypto.js');
const { parseMessengerWebhook, sendPageImage } = await import('../src/services/channels/pages.js');
const { finishWhatsAppSetup, qualityFromRating, pageView } = await import('../src/services/channels/connect.js');
const { serializeBusiness } = await import('../src/services/businessView.js');
const { sendPolicy } = await import('../src/services/messaging.js');
const { dayRange, previousDay, addDays } = await import('../src/services/brief.js');
const { priceOrder } = await import('../src/services/orders.js');
const { Business, Conversation, Customer, DeliveryZone } = await import('../src/models/index.js');
const { createApp } = await import('../src/app.js');
const tiktok = await import('../src/services/channels/tiktok.js');

test('parses WhatsApp text + image + status', () => {
  const body = {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'PN1' },
              contacts: [{ wa_id: '2348011111111', profile: { name: 'Chioma' } }],
              messages: [
                {
                  from: '2348011111111',
                  id: 'wamid.1',
                  timestamp: '1700000000',
                  type: 'text',
                  text: { body: 'How much is the red bag?' },
                },
                {
                  from: '2348011111111',
                  id: 'wamid.2',
                  timestamp: '1700000001',
                  type: 'image',
                  image: { id: 'm1', caption: 'this one' },
                },
              ],
              statuses: [{ id: 'wamid.out', status: 'read' }],
            },
          },
        ],
      },
    ],
  };
  const { messages, statuses } = parseWhatsAppWebhook(body);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].phoneNumberId, 'PN1');
  assert.equal(messages[0].name, 'Chioma');
  assert.equal(messages[0].text, 'How much is the red bag?');
  assert.equal(messages[1].text, '[image: this one]');
  assert.deepEqual(statuses[0], { phoneNumberId: 'PN1', externalId: 'wamid.out', status: 'read', error: undefined });
});

test('parses Instagram messages and echoes', () => {
  const body = {
    object: 'instagram',
    entry: [
      {
        id: 'IG1',
        messaging: [
          {
            sender: { id: 'U1' },
            recipient: { id: 'IG1' },
            timestamp: 1700000000000,
            message: { mid: 'mid.1', text: 'hi' },
          },
          {
            sender: { id: 'IG1' },
            recipient: { id: 'U1' },
            timestamp: 1700000000001,
            message: { mid: 'mid.2', text: 'hello!', is_echo: true },
          },
        ],
      },
    ],
  };
  const { messages, echoes } = parseInstagramWebhook(body);
  assert.equal(messages[0].externalUserId, 'U1');
  assert.equal(messages[0].igUserId, 'IG1');
  assert.equal(echoes[0].externalUserId, 'U1');
});

test('Meta and Paystack signatures', () => {
  const raw = Buffer.from('{"a":1}');
  const meta = 'sha256=' + crypto.createHmac('sha256', 'meta_secret').update(raw).digest('hex');
  assert.ok(verifyMetaSignature(raw, meta, ['other', 'meta_secret']));
  assert.ok(!verifyMetaSignature(raw, meta, ['wrong']));
  assert.ok(!verifyMetaSignature(raw, 'sha256=zz', ['meta_secret']));
  const ps = crypto.createHmac('sha512', 'sk_test').update(raw).digest('hex');
  assert.ok(verifyPaystackSignature(raw, ps, 'sk_test'));
  assert.ok(!verifyPaystackSignature(raw, ps, 'sk_other'));
});

test('history maps to alternating Claude roles starting with user', () => {
  const msgs = toClaudeMessages([
    { sender: 'ai', text: 'Welcome back!' },
    { sender: 'customer', text: 'hi' },
    { sender: 'customer', text: 'price of shoe?' },
    { sender: 'system', text: 'note' },
    { sender: 'ai', text: '₦20,000' },
    { sender: 'agent', text: 'I can do 18k' },
    { sender: 'customer', text: 'ok' },
  ]);
  assert.deepEqual(
    msgs.map((m) => m.role),
    ['user', 'assistant', 'user']
  );
  assert.equal(msgs[0].content, 'hi\nprice of shoe?');
  assert.match(msgs[1].content, /\[Human team member\]: I can do 18k/);
});

test('messaging window rules', () => {
  const now = Date.now();
  const wa = new Conversation({ channel: 'whatsapp', lastInboundAt: new Date(now - 3 * 3600e3) });
  assert.equal(sendPolicy(wa, 'ai').allowed, true);
  wa.lastInboundAt = new Date(now - 30 * 3600e3);
  assert.equal(sendPolicy(wa, 'ai').allowed, false);
  assert.equal(sendPolicy(wa, 'agent').allowed, false);

  const ig = new Conversation({ channel: 'instagram', lastInboundAt: new Date(now - 3 * 24 * 3600e3) });
  assert.equal(sendPolicy(ig, 'ai').allowed, false);
  assert.deepEqual(sendPolicy(ig, 'agent'), { allowed: true, humanAgentTag: true });
  ig.lastInboundAt = new Date(now - 8 * 24 * 3600e3);
  assert.equal(sendPolicy(ig, 'agent').allowed, false);
});

test('customer facts', () => {
  const c = new Customer({});
  c.setFact('Birthday', '04-12');
  c.setFact('preferred size', '42');
  c.setFact('preferred size', '43');
  assert.equal(c.birthday, '04-12');
  assert.equal(c.facts.find((f) => f.key === 'preferred_size').value, '43');
  assert.equal(c.facts.length, 2);
});

test('system prompt includes catalog rules, discount cap and channel formatting', () => {
  const prompt = buildSystemPrompt({
    business: {
      name: 'Ada Bags',
      currency: 'NGN',
      agent: { displayName: 'Zara', maxDiscountPercent: 5, instructions: 'Delivery only in Lagos.' },
    },
    customer: { name: 'Chioma', facts: [{ key: 'size', value: 'M' }] },
    conversation: { channel: 'instagram' },
    recentOrders: [],
  });
  assert.match(prompt, /Zara/);
  assert.match(prompt, /Delivery only in Lagos/);
  assert.match(prompt, /5%/);
  assert.match(prompt, /plain text only/);
  assert.match(prompt, /size: M/);
  assert.deepEqual(TOOLS.map((t) => t.name).sort(), [
    'create_payment_request',
    'get_customer_orders',
    'handoff_to_human',
    'remember_customer_fact',
    'search_products',
    'send_product_image',
  ]);
});

test('history attaches recent inbound images as vision blocks', () => {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const msgs = toClaudeMessages([
    { sender: 'customer', text: 'is this in size 12?', mediaUrl: `data:image/png;base64,${b64}`, type: 'image' },
    { sender: 'ai', text: 'Let me check!' },
  ]);
  assert.equal(msgs[0].role, 'user');
  assert.ok(Array.isArray(msgs[0].content));
  assert.deepEqual(msgs[0].content[0], { type: 'text', text: 'is this in size 12?' });
  assert.deepEqual(msgs[0].content[1], {
    type: 'image',
    source: { type: 'base64', media_type: 'image/png', data: b64 },
  });

  const plain = toClaudeMessages([{ sender: 'customer', text: 'hi' }]);
  assert.equal(typeof plain[0].content, 'string');

  // An unsent approval-mode draft is never treated as part of the conversation history.
  const withDraft = toClaudeMessages([
    { sender: 'customer', text: 'hi' },
    { sender: 'ai', text: 'draft reply', status: 'draft' },
  ]);
  assert.deepEqual(
    withDraft.map((m) => m.role),
    ['user']
  );
});

test('parses image and audio attachments on Instagram and Messenger', () => {
  const ig = parseInstagramWebhook({
    object: 'instagram',
    entry: [
      {
        id: 'IG1',
        messaging: [
          {
            sender: { id: 'U1' },
            recipient: { id: 'IG1' },
            timestamp: 1700000000000,
            message: {
              mid: 'mid.1',
              attachments: [{ type: 'image', payload: { url: 'https://cdn.example/photo.jpg' } }],
            },
          },
        ],
      },
    ],
  });
  assert.deepEqual(
    [ig.messages[0].type, ig.messages[0].text, ig.messages[0].mediaUrl],
    ['image', '[image]', 'https://cdn.example/photo.jpg']
  );

  const fb = parseMessengerWebhook({
    object: 'page',
    entry: [
      {
        id: 'PAGE1',
        messaging: [
          {
            sender: { id: 'PSID1' },
            recipient: { id: 'PAGE1' },
            timestamp: 1700000000000,
            message: {
              mid: 'm.1',
              attachments: [{ type: 'audio', payload: { url: 'https://cdn.example/voice.ogg' } }],
            },
          },
        ],
      },
    ],
  });
  assert.deepEqual(
    [fb.messages[0].type, fb.messages[0].text, fb.messages[0].mediaUrl],
    ['audio', '[audio]', 'https://cdn.example/voice.ogg']
  );
});

test('image sends: WhatsApp link+caption, Instagram and Messenger attachments', async () => {
  const meta = fakeMeta({
    'POST /PN1/messages': () => [200, { messages: [{ id: 'wamid.1' }] }],
    'POST /me/messages': () => [200, { message_id: 'mid.1' }],
  });
  try {
    const wa = await sendWhatsAppImage({
      phoneNumberId: 'PN1',
      accessToken: 'wa',
      to: '23480',
      imageUrl: 'https://cdn.example/a.jpg',
      caption: 'Ankara Wrap Dress',
    });
    assert.equal(wa.externalId, 'wamid.1');
    assert.equal(meta.calls[0].body.type, 'image');
    assert.deepEqual(meta.calls[0].body.image, { link: 'https://cdn.example/a.jpg', caption: 'Ankara Wrap Dress' });

    await sendInstagramImage({
      accessToken: 'ig',
      recipientId: 'U1',
      imageUrl: 'https://cdn.example/a.jpg',
      connectedVia: 'instagram_login',
    });
    assert.deepEqual(meta.calls[1].body.message.attachment, {
      type: 'image',
      payload: { url: 'https://cdn.example/a.jpg' },
    });

    await sendPageImage({ accessToken: 'fb', recipientId: 'P1', imageUrl: 'https://cdn.example/a.jpg' });
    assert.deepEqual(meta.calls[2].body.message.attachment, {
      type: 'image',
      payload: { url: 'https://cdn.example/a.jpg', is_reusable: true },
    });
  } finally {
    meta.restore();
  }
});

test('downloads WhatsApp media via the two-step Graph URL with the bearer token', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), auth: init.headers?.Authorization });
    if (String(url).includes('/MEDIA1')) {
      return new Response(
        JSON.stringify({ url: 'https://cdn.example/voice.ogg', mime_type: 'audio/ogg', file_size: 4 }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': 'audio/ogg' } });
  };
  try {
    const media = await downloadWhatsAppMedia({ mediaId: 'MEDIA1', accessToken: 'wa-token' });
    assert.equal(media.dataUrl, 'data:audio/ogg;base64,AQIDBA==');
    assert.equal(calls[0].auth, 'Bearer wa-token');
    assert.equal(calls[1].url, 'https://cdn.example/voice.ogg');
    assert.equal(calls[1].auth, 'Bearer wa-token');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('day ranges in Lagos time', () => {
  const [start, end] = dayRange('2026-11-29', 'Africa/Lagos');
  assert.equal(start.toISOString(), '2026-11-28T23:00:00.000Z');
  assert.equal(end.toISOString(), '2026-11-29T23:00:00.000Z');
  assert.equal(previousDay('2026-03-01'), '2026-02-28');
  assert.equal(addDays('2026-03-01', -7), '2026-02-22');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('order pricing charges delivery after discount and enforces the handoff limit', () => {
  const lines = [{ unitPrice: 10000, quantity: 2 }]; // ₦20,000 of goods
  const priced = priceOrder({ lines, discountPercent: 10, maxDiscountPercent: 10, deliveryFee: 3000, currency: 'NGN' });
  assert.deepEqual(priced, { subtotal: 20000, discount: 2000, deliveryFee: 3000, total: 21000 });
  // Delivery is never discounted.
  assert.equal(priceOrder({ lines, discountPercent: 50, maxDiscountPercent: 50, deliveryFee: 3000 }).total, 13000);
  // A discount above the business cap is clamped.
  assert.equal(priceOrder({ lines, discountPercent: 90, maxDiscountPercent: 10 }).discount, 2000);
  // Orders over the threshold raise a BIG_ORDER error the agent turns into a handoff.
  try {
    priceOrder({ lines, deliveryFee: 3000, maxTotal: 20000 });
    assert.fail('expected BIG_ORDER');
  } catch (err) {
    assert.equal(err.code, 'BIG_ORDER');
    assert.match(err.message, /handoff/);
  }
  assert.equal(priceOrder({ lines, deliveryFee: 3000, maxTotal: 23000 }).total, 23000);
});

test('webhook endpoints: verify handshake and reject bad signatures', async () => {
  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/webhooks/meta?hub.mode=subscribe&hub.verify_token=verify_me&hub.challenge=42`);
    assert.equal(r.status, 200);
    assert.equal(await r.text(), '42');
    r = await fetch(`${base}/webhooks/meta?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42`);
    assert.equal(r.status, 403);
    r = await fetch(`${base}/webhooks/meta`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' },
      body: '{}',
    });
    assert.equal(r.status, 401);
    r = await fetch(`${base}/health`);
    assert.equal(r.status, 200);
    // No database in these unit tests: alive, but not ready for traffic.
    r = await fetch(`${base}/ready`);
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { ok: false, mongo: 'disconnected' });
  } finally {
    server.close();
  }
});

test('system prompt follows the agent handoff and payment-link settings', () => {
  const base = {
    business: { name: 'Ada Bags', currency: 'NGN', agent: {} },
    customer: { name: 'Chioma', facts: [] },
    conversation: { channel: 'whatsapp' },
    recentOrders: [],
    deliveryZones: [
      { _id: 'zone_1', name: 'Lagos', areas: ['Lekki'], fee: 3000, minDays: 1, maxDays: 2, active: true },
    ],
  };
  const prompt = buildSystemPrompt(base);
  assert.match(prompt, /\[id: zone_1\]/);
  assert.match(prompt, /pass the matching delivery_zone_id/);
  assert.match(prompt, /complaints, refunds or an upset customer/);

  const custom = buildSystemPrompt({
    ...base,
    business: {
      name: 'Ada Bags',
      currency: 'NGN',
      agent: {
        autoPaymentLinks: false,
        handoffWhen: { upset: false, asksHuman: false, bigOrder: true },
        handoffOrderOver: 50000,
      },
    },
  });
  assert.match(custom, /call handoff_to_human and tell the customer the team will send payment details/);
  assert.doesNotMatch(custom, /complaints, refunds or an upset customer/);
  assert.match(custom, /orders over ₦50,000/);
});

test('delivery zone form: full saves reset pickup fields, toggles leave them alone', () => {
  assert.deepEqual(zoneUpdate({ active: false }), { active: false });
  const toDelivery = zoneUpdate({ name: 'Lekki', areas: ['Lekki'], fee: 3000, minDays: 1, maxDays: 2 });
  assert.equal(toDelivery.type, 'delivery');
  assert.equal(toDelivery.hours, '');
  const pickup = zoneUpdate({ name: 'Store', type: 'pickup', hours: ' Mon–Sat ', fee: 0 });
  assert.deepEqual([pickup.type, pickup.hours], ['pickup', 'Mon–Sat']);
  assert.throws(() => zoneUpdate({ areas: 'Lekki' }), /areas must be a list/);
});

test('delivery zone model keeps days in order and tidies areas', async () => {
  const z = new DeliveryZone({
    business: '507f1f77bcf86cd799439011',
    name: 'Mainland',
    areas: [' Yaba ', '', 'Ikeja'],
    minDays: 3,
    maxDays: 1,
  });
  await z.validate();
  assert.equal(z.maxDays, 3);
  assert.deepEqual([...z.areas], ['Yaba', 'Ikeja']);
  await assert.rejects(new DeliveryZone({ business: '507f1f77bcf86cd799439011', name: 'X', fee: -5 }).validate());
});

test('new businesses start a Growth trial with agent defaults', () => {
  const b = new Business({ ownerId: 'u1', name: 'Shop' });
  assert.equal(b.plan.id, 'growth');
  assert.equal(b.plan.status, 'trialing');
  const days = (b.plan.trialEndsAt - Date.now()) / 86400000;
  assert.ok(days > 13.9 && days <= 14);
  assert.equal(b.agent.tone, 'warm');
  assert.equal(b.agent.handoffOrderOver, 100000);
});

test('secrets are encrypted at rest and decrypted on read', () => {
  const enc = encryptSecret('EAAG-token');
  assert.match(enc, /^enc:v1:/);
  assert.notEqual(encryptSecret('EAAG-token'), enc); // random IV each time
  assert.equal(decryptSecret(enc), 'EAAG-token');
  assert.equal(decryptSecret('legacy-plain'), 'legacy-plain'); // saved before encryption: still readable
  assert.equal(encryptSecret(enc), enc); // never double-encrypted
  assert.throws(() => decryptSecret(enc.slice(0, -4) + 'AAAA')); // tampering is detected

  const b = new Business({ ownerId: 'u1', name: 'Shop' });
  b.channels.whatsapp.accessToken = 'wa-token';
  b.paystack.secretKey = 'sk_live_x';
  assert.equal(b.channels.whatsapp.accessToken, 'wa-token');
  assert.match(b.get('channels.whatsapp.accessToken', null, { getters: false }), /^enc:v1:/);
  assert.match(b.get('paystack.secretKey', null, { getters: false }), /^enc:v1:/);
  assert.match(randomPin(), /^\d{6}$/);
});

test('the app never receives tokens, PINs or keys', () => {
  const b = new Business({ ownerId: 'u1', name: 'Shop' });
  Object.assign(b.channels.whatsapp, { accessToken: 'wa', pin: '123456', phoneNumberId: 'PN1' });
  b.channels.messenger.accessToken = 'page';
  b.meta.userToken = 'user';
  b.paystack.secretKey = 'sk';
  const o = serializeBusiness(b);
  const json = JSON.stringify(o);
  for (const secret of ['enc:v1:', '123456', '"wa"', '"page"', '"user"', '"sk"'])
    assert.ok(!json.includes(secret), `leaked ${secret}`);
  assert.equal(o.channels.whatsapp.hasToken, true);
  assert.equal(o.channels.whatsapp.status, 'connected'); // hand-connected numbers count as connected
  assert.equal(o.channels.messenger.hasToken, true);
  assert.equal(o.channels.instagram.hasToken, false);
  assert.deepEqual(o.meta, { hasFacebookLogin: true });
  assert.equal(o.paystack.hasKey, true);
});

test('parses Messenger messages, postbacks and echoes', () => {
  const { messages, echoes } = parseMessengerWebhook({
    object: 'page',
    entry: [
      {
        id: 'PAGE1',
        messaging: [
          {
            sender: { id: 'PSID1' },
            recipient: { id: 'PAGE1' },
            timestamp: 1700000000000,
            message: { mid: 'm.1', text: 'Do you deliver to Abuja?' },
          },
          {
            sender: { id: 'PSID1' },
            recipient: { id: 'PAGE1' },
            timestamp: 1700000000001,
            postback: { mid: 'm.2', title: 'Get started', payload: 'GET_STARTED' },
          },
          {
            sender: { id: 'PAGE1' },
            recipient: { id: 'PSID1' },
            timestamp: 1700000000002,
            message: { mid: 'm.3', text: 'Yes!', is_echo: true },
          },
          { sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1700000000003, read: { watermark: 1 } },
        ],
      },
    ],
  });
  assert.deepEqual(
    messages.map((m) => [m.pageId, m.externalUserId, m.text]),
    [
      ['PAGE1', 'PSID1', 'Do you deliver to Abuja?'],
      ['PAGE1', 'PSID1', 'Get started'],
    ]
  );
  assert.deepEqual([echoes[0].pageId, echoes[0].externalUserId, echoes[0].text], ['PAGE1', 'PSID1', 'Yes!']);
});

test('Page list for the picker shows the linked Instagram account, never tokens', () => {
  const v = pageView({
    id: 'P1',
    name: "Ada's Closet",
    access_token: 'secret',
    picture: { data: { url: 'https://x/p.jpg' } },
    instagram_business_account: { id: 'IG1', username: 'adascloset.ng' },
  });
  assert.deepEqual(v, {
    id: 'P1',
    name: "Ada's Closet",
    picture: 'https://x/p.jpg',
    instagram: { id: 'IG1', username: 'adascloset.ng', picture: null },
  });
  assert.equal(pageView({ id: 'P2', name: 'No IG' }).instagram, null);
  assert.deepEqual(['GREEN', 'yellow', 'RED', undefined].map(qualityFromRating), ['high', 'medium', 'low', 'unknown']);
});

/** Replace fetch with a fake Meta; returns the calls made. */
function fakeMeta(routes) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname.replace(/^\/v[\d.]+/, '');
    calls.push({ method: init.method || 'GET', path, body: init.body ? JSON.parse(init.body) : undefined });
    const hit = routes[`${init.method || 'GET'} ${path}`];
    const [status, body] = hit ? hit() : [404, { error: { message: `no fake for ${path}` } }];
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, restore: () => (globalThis.fetch = realFetch) };
}

function whatsappBusiness() {
  const b = new Business({ ownerId: 'u1', name: 'Shop' });
  Object.assign(b.channels.whatsapp, {
    accessToken: 'biz-token',
    businessAccountId: 'WABA1',
    phoneNumberId: 'PN1',
    status: 'needs_attention',
  });
  b.save = async () => b;
  return b;
}

test('WhatsApp setup: subscribes the app, registers the number with a PIN, saves the details', async () => {
  const meta = fakeMeta({
    'POST /WABA1/subscribed_apps': () => [200, { success: true }],
    'POST /PN1/register': () => [200, { success: true }],
    'GET /PN1': () => [
      200,
      { display_phone_number: '+234 801 234 5678', verified_name: "Ada's Closet", quality_rating: 'GREEN' },
    ],
  });
  try {
    const b = await finishWhatsAppSetup(whatsappBusiness());
    assert.deepEqual(
      meta.calls.map((c) => `${c.method} ${c.path}`),
      ['POST /WABA1/subscribed_apps', 'POST /PN1/register', 'GET /PN1']
    );
    const pin = meta.calls[1].body.pin;
    assert.match(pin, /^\d{6}$/);
    assert.equal(meta.calls[1].body.messaging_product, 'whatsapp');
    const wa = b.channels.whatsapp;
    assert.deepEqual(
      [wa.status, wa.enabled, wa.displayPhone, wa.verifiedName, wa.quality, wa.pin],
      ['connected', true, '+234 801 234 5678', "Ada's Closet", 'high', pin]
    );
  } finally {
    meta.restore();
  }
});

test('WhatsApp setup: a PIN clash keeps the token and asks for the existing PIN', async () => {
  const meta = fakeMeta({
    'POST /WABA1/subscribed_apps': () => [200, { success: true }],
    'POST /PN1/register': () => [400, { error: { message: 'Two step verification PIN Mismatch', code: 133005 } }],
  });
  try {
    const b = await finishWhatsAppSetup(whatsappBusiness(), { pin: '111111' });
    const wa = b.channels.whatsapp;
    assert.equal(wa.status, 'needs_attention');
    assert.equal(wa.enabled, false);
    assert.equal(wa.lastError.step, 'register');
    assert.match(wa.lastError.message, /two-step verification PIN/);
    assert.equal(wa.accessToken, 'biz-token'); // kept, so a retry skips Meta's popup
    assert.equal(wa.pin, undefined); // the wrong PIN isn't kept
  } finally {
    meta.restore();
  }
});

test('system prompt quotes active delivery zones and the chosen tone', () => {
  const zones = [
    { name: 'Lagos Island', areas: ['Lekki', 'Ajah'], fee: 3000, minDays: 1, maxDays: 2, active: true },
    { name: 'Store', type: 'pickup', areas: ['Admiralty Way'], hours: 'Mon–Sat', fee: 0, active: true },
    { name: 'Abuja', areas: [], fee: 6000, minDays: 3, maxDays: 3, active: false },
  ];
  const text = describeDeliveryZones(zones, 'NGN');
  assert.match(text, /Lagos Island \(Lekki, Ajah\): ₦3,000, 1-2 days/);
  assert.match(text, /Pickup: Store \(Admiralty Way\), Mon–Sat, free/);
  assert.doesNotMatch(text, /Abuja/);
  assert.match(describeDeliveryZones([]), /none set/);

  const prompt = buildSystemPrompt({
    business: { name: 'Ada Bags', currency: 'NGN', agent: { tone: 'pidgin' } },
    customer: { name: 'Chioma', facts: [] },
    conversation: { channel: 'whatsapp' },
    recentOrders: [],
    deliveryZones: zones,
  });
  assert.match(prompt, /Nigerian Pidgin by default/);
  assert.match(prompt, /## Delivery[\s\S]*Lagos Island/);
});

/* ---------- TikTok ---------- */

const ttSign = (raw, t, secret = 'tt_secret') =>
  `t=${t},s=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;

test('TikTok webhook signatures: right secret and fresh timestamp only', () => {
  const raw = Buffer.from('{"event":"im_receive_msg"}');
  const now = 1_800_000_000;
  assert.equal(tiktok.verifyTikTokSignature(raw, ttSign(raw, now), 'tt_secret', now), true);
  assert.equal(tiktok.verifyTikTokSignature(raw, ttSign(raw, now, 'wrong'), 'tt_secret', now), false);
  assert.equal(tiktok.verifyTikTokSignature(raw, ttSign(raw, now - 3600), 'tt_secret', now), false); // replayed
  assert.equal(tiktok.verifyTikTokSignature(raw, 'garbage', 'tt_secret', now), false);
  assert.equal(tiktok.verifyTikTokSignature(raw, undefined, 'tt_secret', now), false);
});

test('parses TikTok DMs: customer messages, business echoes, other events ignored', () => {
  const dm = (event, content) => ({ event, user_openid: 'BIZ1', content: JSON.stringify(content) });
  const inbound = tiktok.parseTikTokWebhook(
    dm('im_receive_msg', {
      type: 'text',
      message_id: 'tm1',
      timestamp: 1700000000000,
      conversation_id: 'CONV1',
      from: 'chioma',
      from_user: { id: 'U1' },
      to: 'shop',
      to_user: { id: 'BIZ1' },
      text: { body: 'How much is the bag?' },
    })
  );
  assert.deepEqual(
    [
      inbound.kind,
      inbound.businessId,
      inbound.externalUserId,
      inbound.name,
      inbound.threadId,
      inbound.externalId,
      inbound.text,
      inbound.timestamp.getTime(),
    ],
    ['inbound', 'BIZ1', 'U1', 'chioma', 'CONV1', 'tm1', 'How much is the bag?', 1700000000000]
  );
  const echo = tiktok.parseTikTokWebhook(
    dm('im_send_msg', {
      type: 'text',
      message_id: 'tm2',
      conversation_id: 'CONV1',
      from_user: { id: 'BIZ1' },
      to_user: { id: 'U1' },
      text: { body: 'N15,000' },
    })
  );
  assert.deepEqual([echo.kind, echo.externalUserId, echo.text], ['echo', 'U1', 'N15,000']);
  const image = tiktok.parseTikTokWebhook(
    dm('im_receive_msg', {
      type: 'image',
      message_id: 'tm3',
      conversation_id: 'CONV1',
      from_user: { id: 'U1' },
      to_user: { id: 'BIZ1' },
      image: { media_id: 'M1' },
    })
  );
  assert.deepEqual([image.type, image.text], ['image', '[image]']);
  assert.equal(tiktok.parseTikTokWebhook({ event: 'im_mark_read_msg', user_openid: 'BIZ1', content: '{}' }), null);
  assert.equal(tiktok.parseTikTokWebhook({ event: 'im_receive_msg', content: 'not json' }), null);
});

test('TikTok login link: signed state that the callback can trust, and nothing else', () => {
  const url = new URL(tiktok.tiktokAuthorizeUrl({ businessId: 'B1', userId: 'u1' }));
  assert.equal(url.origin + url.pathname, 'https://www.tiktok.com/v2/auth/authorize');
  assert.equal(url.searchParams.get('client_key'), 'tt_app');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:4000/oauth/tiktok/callback');
  assert.match(url.searchParams.get('scope'), /message\.list\.send/);
  assert.deepEqual(tiktok.readTikTokState(url.searchParams.get('state')), { businessId: 'B1', userId: 'u1' });

  const state = tiktok.signTikTokState({ businessId: 'B1', userId: 'u1' }, 0);
  assert.throws(() => tiktok.readTikTokState(state, 16 * 60_000), /too long/); // expired
  const [payload] = state.split('.');
  const forged = `${Buffer.from(JSON.stringify({ b: 'B2', u: 'u1', exp: Date.now() + 60_000 })).toString('base64url')}.${state.split('.')[1]}`;
  assert.throws(() => tiktok.readTikTokState(forged), /invalid/);
  assert.throws(() => tiktok.readTikTokState(`${payload}`), /invalid/);
});

test('outside calls give up after their timeout instead of hanging', async () => {
  const { graphRequest } = await import('../src/services/channels/graph.js');
  const realFetch = globalThis.fetch;
  let sawSignal = false;
  // AbortSignal.timeout() doesn't keep Node's event loop alive (in the app, the server does).
  // Hold it open for this test, or Node may end the file before the abort fires.
  const keepAlive = setInterval(() => {}, 1000);
  // A server that never answers: the request only ends when its signal aborts.
  globalThis.fetch = (_url, init = {}) =>
    new Promise((_resolve, reject) => {
      sawSignal = Boolean(init.signal);
      init.signal?.addEventListener('abort', () => reject(init.signal.reason));
    });
  try {
    const started = Date.now();
    await assert.rejects(
      graphRequest('https://graph.facebook.com/v27.0/me', { timeoutMs: 50 }),
      (err) => err.name === 'TimeoutError'
    );
    assert.ok(sawSignal, 'fetch receives an abort signal');
    assert.ok(Date.now() - started < 2000, 'gives up promptly');
  } finally {
    clearInterval(keepAlive);
    globalThis.fetch = realFetch;
  }
});

test('TikTok replies are allowed for 48 hours after the customer writes', () => {
  const now = Date.now();
  const tt = new Conversation({ channel: 'tiktok', lastInboundAt: new Date(now - 30 * 3600e3) });
  assert.equal(sendPolicy(tt, 'ai').allowed, true);
  tt.lastInboundAt = new Date(now - 49 * 3600e3);
  assert.equal(sendPolicy(tt, 'agent').allowed, false);
  assert.match(sendPolicy(tt, 'ai').reason, /48-hour TikTok window/);
});

function tiktokBusiness(fields) {
  const b = new Business({ ownerId: 'u1', name: 'Shop' });
  Object.assign(b.channels.tiktok, {
    businessId: 'BIZ1',
    accessToken: 'old',
    refreshToken: 'r1',
    enabled: true,
    ...fields,
  });
  b.save = async () => b;
  return b;
}

test('TikTok tokens: reused while fresh, refreshed near expiry, reconnect asked when the refresh lapses', async () => {
  const now = Date.now();
  const fresh = tiktokBusiness({ expiresAt: new Date(now + 3600e3) });
  assert.equal(await tiktok.tiktokAccessToken(fresh, now), 'old');

  const api = fakeMeta({
    'POST /open_api/v1.3/tt_user/oauth2/refresh_token/': () => [
      200,
      {
        code: 0,
        message: 'OK',
        data: { access_token: 'new', refresh_token: 'r2', expires_in: 86400, refresh_token_expires_in: 2592000 },
      },
    ],
  });
  try {
    const stale = tiktokBusiness({ expiresAt: new Date(now + 60e3), refreshExpiresAt: new Date(now + 86400e3) });
    assert.equal(await tiktok.tiktokAccessToken(stale, now), 'new');
    assert.deepEqual(api.calls[0].body, {
      client_id: 'tt_app',
      client_secret: 'tt_secret',
      grant_type: 'refresh_token',
      refresh_token: 'r1',
    });
    const tt = stale.channels.tiktok;
    assert.deepEqual([tt.refreshToken, tt.status, tt.expiresAt.getTime()], ['r2', 'connected', now + 86400e3]);
  } finally {
    api.restore();
  }

  const lapsed = tiktokBusiness({ expiresAt: new Date(now - 1), refreshExpiresAt: new Date(now - 1) });
  await assert.rejects(tiktok.tiktokAccessToken(lapsed, now), /Reconnect TikTok/);
  assert.equal(lapsed.channels.tiktok.status, 'needs_reauth');
});

test('TikTok send: replies into the conversation with the Access-Token header', async () => {
  const realFetch = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ code: 0, data: { message: { message_id: 'tm9' } } }));
  };
  try {
    const r = await tiktok.sendTikTokText({
      accessToken: 'tok',
      businessId: 'BIZ1',
      conversationId: 'CONV1',
      text: 'Hello!',
    });
    assert.equal(r.externalId, 'tm9');
    assert.equal(seen.url, 'https://business-api.tiktok.com/open_api/v1.3/business/message/send/');
    assert.equal(seen.headers['Access-Token'], 'tok');
    assert.deepEqual(seen.body, {
      business_id: 'BIZ1',
      recipient_type: 'CONVERSATION',
      recipient: 'CONV1',
      message_type: 'TEXT',
      text: { body: 'Hello!' },
    });

    // TikTok reports errors with HTTP 200 and a non-zero code.
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ code: 40001, message: 'Conversation window expired' }));
    await assert.rejects(
      tiktok.sendTikTokText({ accessToken: 'tok', businessId: 'BIZ1', conversationId: 'CONV1', text: 'x' }),
      /window expired/
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the app never receives TikTok tokens', () => {
  const b = tiktokBusiness({ accessToken: 'tt-access', refreshToken: 'tt-refresh' });
  const o = serializeBusiness(b);
  const json = JSON.stringify(o);
  for (const secret of ['tt-access', 'tt-refresh', 'enc:v1:']) assert.ok(!json.includes(secret), `leaked ${secret}`);
  assert.equal(o.channels.tiktok.hasToken, true);
  assert.equal(o.channels.tiktok.businessId, 'BIZ1');
});

test('TikTok webhook endpoint rejects unsigned requests', async () => {
  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await fetch(`${base}/webhooks/tiktok`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'tiktok-signature': 't=1,s=00' },
      body: '{}',
    });
    assert.equal(r.status, 401);
  } finally {
    server.close();
  }
});
