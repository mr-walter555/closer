import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.META_APP_SECRET = 'meta_secret';
process.env.META_VERIFY_TOKEN = 'verify_me';
process.env.AGENT_DEBOUNCE_MS = '0';

const { parseWhatsAppWebhook } = await import('../src/services/channels/whatsapp.js');
const { parseInstagramWebhook } = await import('../src/services/channels/instagram.js');
const { verifyMetaSignature } = await import('../src/services/channels/graph.js');
const { verifyPaystackSignature } = await import('../src/services/paystack.js');
const { toClaudeMessages, buildSystemPrompt, TOOLS } = await import('../src/services/agent.js');
const { sendPolicy } = await import('../src/services/messaging.js');
const { dayRange, previousDay } = await import('../src/services/brief.js');
const { Conversation, Customer } = await import('../src/models/index.js');
const { createApp } = await import('../src/app.js');

test('parses WhatsApp text + image + status', () => {
  const body = {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: 'PN1' },
      contacts: [{ wa_id: '2348011111111', profile: { name: 'Chioma' } }],
      messages: [
        { from: '2348011111111', id: 'wamid.1', timestamp: '1700000000', type: 'text', text: { body: 'How much is the red bag?' } },
        { from: '2348011111111', id: 'wamid.2', timestamp: '1700000001', type: 'image', image: { id: 'm1', caption: 'this one' } },
      ],
      statuses: [{ id: 'wamid.out', status: 'read' }],
    } }] }],
  };
  const { messages, statuses } = parseWhatsAppWebhook(body);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].phoneNumberId, 'PN1');
  assert.equal(messages[0].name, 'Chioma');
  assert.equal(messages[0].text, 'How much is the red bag?');
  assert.equal(messages[1].text, '[image: this one]');
  assert.deepEqual(statuses[0], { externalId: 'wamid.out', status: 'read', error: undefined });
});

test('parses Instagram messages and echoes', () => {
  const body = {
    object: 'instagram',
    entry: [{ id: 'IG1', messaging: [
      { sender: { id: 'U1' }, recipient: { id: 'IG1' }, timestamp: 1700000000000, message: { mid: 'mid.1', text: 'hi' } },
      { sender: { id: 'IG1' }, recipient: { id: 'U1' }, timestamp: 1700000000001, message: { mid: 'mid.2', text: 'hello!', is_echo: true } },
    ] }],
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
  assert.deepEqual(msgs.map((m) => m.role), ['user', 'assistant', 'user']);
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
    business: { name: 'Ada Bags', currency: 'NGN', agent: { displayName: 'Zara', maxDiscountPercent: 5, instructions: 'Delivery only in Lagos.' } },
    customer: { name: 'Chioma', facts: [{ key: 'size', value: 'M' }] },
    conversation: { channel: 'instagram' },
    recentOrders: [],
  });
  assert.match(prompt, /Zara/);
  assert.match(prompt, /Delivery only in Lagos/);
  assert.match(prompt, /5%/);
  assert.match(prompt, /plain text only/);
  assert.match(prompt, /size: M/);
  assert.deepEqual(TOOLS.map((t) => t.name).sort(), ['create_payment_link', 'get_customer_orders', 'handoff_to_human', 'remember_customer_fact', 'search_products']);
});

test('day ranges in Lagos time', () => {
  const [start, end] = dayRange('2026-11-29', 'Africa/Lagos');
  assert.equal(start.toISOString(), '2026-11-28T23:00:00.000Z');
  assert.equal(end.toISOString(), '2026-11-29T23:00:00.000Z');
  assert.equal(previousDay('2026-03-01'), '2026-02-28');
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
    r = await fetch(`${base}/webhooks/meta`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' }, body: '{}' });
    assert.equal(r.status, 401);
    r = await fetch(`${base}/health`);
    assert.equal(r.status, 200);
  } finally {
    server.close();
  }
});
