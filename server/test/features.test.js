import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.LOG_LEVEL = 'silent';
process.env.META_VERIFY_TOKEN = 'verify_me';
process.env.AGENT_DEBOUNCE_MS = '0';
process.env.TRANSCRIPTION_API_KEY = 'tr_test';

const { publishEvent, subscribeEvents, eventSubscriberCount, encodeBridgeMessage, decodeBridgeMessage } =
  await import('../src/services/events.js');
const { buildFollowUpText, followUpSkipReason, MAX_AUTO_FOLLOW_UPS } = await import('../src/services/followups.js');
const { templateBody, templateVariableCount, listWhatsAppTemplates, sendWhatsAppTemplate } =
  await import('../src/services/channels/whatsapp.js');
const { templateComponents } = await import('../src/services/messaging.js');
const { Conversation } = await import('../src/models/index.js');
const { parseDataUrl, transcribeAudioDataUrl } = await import('../src/services/transcribe.js');
const { birthdayMonthDay, todayPartsInTz, birthdayMatches, birthdayParams } =
  await import('../src/services/campaigns.js');
const { normalizePhoneNumber, briefTemplateParams } = await import('../src/services/briefWhatsApp.js');
const { setAgentRunner, scheduleAgentReply, drainAgentQueue } = await import('../src/services/agentQueue.js');

const { createShutdown } = await import('../src/shutdown.js');
const { runOncePerSlot, holdLock, setLockClient } = await import('../src/services/locks.js');

/** Just enough of Redis for the lock helpers: SET NX with expiry, and the two Lua scripts. */
function fakeRedis() {
  const store = new Map();
  const calls = { renew: 0, release: 0 };
  return {
    store,
    calls,
    async set(key, value, _px, _ttl, nx) {
      if (nx === 'NX' && store.has(key)) return null;
      store.set(key, value);
      return 'OK';
    },
    async eval(script, _n, key, token) {
      const mine = store.get(key) === token;
      if (script.includes('pexpire')) {
        calls.renew++;
        return mine ? 1 : 0;
      }
      calls.release++;
      if (mine) store.delete(key);
      return mine ? 1 : 0;
    },
  };
}

const HOUR = 60 * 60 * 1000;

test('graceful shutdown runs its steps in order once, and forces exit when a step hangs', async () => {
  const quiet = { info() {}, error() {} };

  // Normal run: every step in order, then exit 0; a second signal is ignored.
  const order = [];
  const exits = [];
  const shutdown = createShutdown({
    steps: ['crons', 'http', 'agent', 'redis', 'mongo'].map((name) => ({ name, run: async () => order.push(name) })),
    exit: (code) => exits.push(code),
    log: quiet,
  });
  const first = shutdown('SIGTERM');
  const second = shutdown('SIGINT');
  assert.equal(first, second, 'a second signal joins the shutdown already running');
  await first;
  assert.deepEqual(order, ['crons', 'http', 'agent', 'redis', 'mongo']);
  assert.deepEqual(exits, [0]);

  // A failing step is logged, later steps still run, and the exit code is 1.
  const ran = [];
  const failExits = [];
  await createShutdown({
    steps: [
      {
        name: 'boom',
        run: async () => {
          throw new Error('nope');
        },
      },
      { name: 'after', run: async () => ran.push('after') },
    ],
    exit: (code) => failExits.push(code),
    log: quiet,
  })('SIGTERM');
  assert.deepEqual(ran, ['after']);
  assert.deepEqual(failExits, [1]);

  // A step that never finishes: the time limit forces exit 1.
  const hangExits = [];
  createShutdown({
    steps: [{ name: 'stuck', run: () => new Promise(() => {}) }],
    timeoutMs: 30,
    exit: (code) => hangExits.push(code),
    log: quiet,
  })('SIGTERM');
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(hangExits, [1]);
});

test('production refuses to start with a placeholder verify token or no Meta app secret', async () => {
  const { productionConfigProblems } = await import('../src/config.js');
  // Obviously fake values (long enough to pass, no randomness for secret scanners to flag).
  const good = { META_VERIFY_TOKEN: 'test-verify-token-not-real', META_APP_SECRET: 'app_secret' };
  assert.deepEqual(productionConfigProblems(good), []);
  assert.equal(productionConfigProblems({}).length, 2);
  for (const token of ['closer-verify-token', 'pick-a-long-random-string', 'short']) {
    const problems = productionConfigProblems({ ...good, META_VERIFY_TOKEN: token });
    assert.equal(problems.length, 1, token);
    assert.match(problems[0], /META_VERIFY_TOKEN/);
  }
  assert.match(productionConfigProblems({ ...good, META_APP_SECRET: '' })[0], /META_APP_SECRET/);
});

test('scheduled jobs run on one instance per tick when Redis is shared', async () => {
  const minute = Date.UTC(2026, 11, 15, 7, 0, 0);
  let runs = 0;
  const job = async () => ++runs;
  try {
    // No Redis: a single server just runs the job.
    setLockClient(null);
    await runOncePerSlot('brief', job, { now: minute });
    await runOncePerSlot('brief', job, { now: minute });
    assert.equal(runs, 2);

    // Three instances fire the same tick: only one runs it.
    runs = 0;
    setLockClient(fakeRedis());
    const results = await Promise.all([0, 15, 900].map((ms) => runOncePerSlot('brief', job, { now: minute + ms })));
    assert.equal(runs, 1);
    assert.equal(results.filter((r) => r?.skipped).length, 2);

    // The next tick runs again; a different job in the same minute is independent.
    await runOncePerSlot('brief', job, { now: minute + 60_000 });
    await runOncePerSlot('followups', job, { now: minute });
    assert.equal(runs, 3);

    // Redis unreachable: skip rather than risk a duplicate send.
    setLockClient({
      set: async () => {
        throw new Error('connection refused');
      },
    });
    const quiet = console.error;
    console.error = () => {};
    try {
      assert.deepEqual(await runOncePerSlot('brief', job, { now: minute + 120_000 }), { skipped: true });
    } finally {
      console.error = quiet;
    }
    assert.equal(runs, 3);
  } finally {
    setLockClient(null);
  }
});

test('holdLock renews while work runs, releases after, and never frees a lock it lost', async () => {
  const redis = fakeRedis();
  const opts = { redis, ttlMs: 1000, renewEveryMs: 20 };

  // Long work: renewed several times, then released.
  const held = await holdLock(
    'closer:agent-lock:c1',
    async () => {
      await new Promise((r) => setTimeout(r, 90));
      return 'done';
    },
    opts
  );
  assert.deepEqual(held, { acquired: true, result: 'done' });
  assert.ok(redis.calls.renew >= 2, `renewed ${redis.calls.renew} times`);
  assert.equal(redis.store.has('closer:agent-lock:c1'), false);

  // Someone else holds it: we don't run.
  redis.store.set('closer:agent-lock:c2', 'other-worker');
  let ran = false;
  assert.deepEqual(
    await holdLock(
      'closer:agent-lock:c2',
      async () => {
        ran = true;
      },
      opts
    ),
    { acquired: false }
  );
  assert.equal(ran, false);
  assert.equal(redis.store.get('closer:agent-lock:c2'), 'other-worker');

  // Our lock was taken over mid-work: we must not delete the new owner's lock.
  await holdLock(
    'closer:agent-lock:c3',
    async () => {
      redis.store.set('closer:agent-lock:c3', 'new-owner');
    },
    opts
  );
  assert.equal(redis.store.get('closer:agent-lock:c3'), 'new-owner');

  // Work that throws still releases the lock.
  await assert.rejects(
    holdLock(
      'closer:agent-lock:c4',
      async () => {
        throw new Error('boom');
      },
      opts
    ),
    /boom/
  );
  assert.equal(redis.store.has('closer:agent-lock:c4'), false);
});

test('live events are scoped to one business and survive broken listeners', () => {
  const a = [];
  const b = [];
  const unsubA = subscribeEvents('biz-a', (e) => a.push(e));
  const unsubB = subscribeEvents('biz-b', (e) => b.push(e));
  const unsubBroken = subscribeEvents('biz-a', () => {
    throw new Error('boom');
  });

  try {
    assert.equal(eventSubscriberCount('biz-a'), 2);
    publishEvent('biz-a', { type: 'conversation', id: 'c1' });
    assert.equal(a.length, 1);
    assert.equal(a[0].type, 'conversation');
    assert.equal(a[0].id, 'c1');
    assert.ok(a[0].at, 'event gets a timestamp');
    assert.equal(b.length, 0);
    assert.equal(eventSubscriberCount('biz-b'), 1);
  } finally {
    unsubA();
    unsubB();
    unsubBroken();
  }
  publishEvent('biz-a', { type: 'conversation', id: 'c2' });
  assert.equal(a.length, 1);
  assert.equal(eventSubscriberCount('biz-a'), 0);
});

test('follow-up eligibility: due only for unpaid links past the delay in an open AI chat', () => {
  const now = new Date('2026-12-14T12:00:00Z');
  const hoursAgo = (h) => new Date(now.getTime() - h * HOUR);
  const business = { agent: { enabled: true, followUpsEnabled: true, followUpAfterHours: 4 } };
  const order = (over = {}) => ({ status: 'pending_payment', followUpsSent: 0, createdAt: hoursAgo(5), ...over });
  const conversation = (over = {}) =>
    new Conversation({ channel: 'whatsapp', mode: 'ai', lastInboundAt: hoursAgo(5.5), ...over });
  // A document method would be lost by spreading; attach the real prototype method for these stubs.
  const conv = Conversation.prototype.windowOpen;
  const convOf = (over) => Object.assign(conversation(over), { windowOpen: conv });

  assert.equal(followUpSkipReason(order(), convOf(), business, now), null);
  assert.equal(followUpSkipReason(order({ createdAt: hoursAgo(2) }), convOf(), business, now), 'not due yet');
  assert.equal(followUpSkipReason(order({ status: 'paid' }), convOf(), business, now), 'not pending');
  assert.equal(
    followUpSkipReason(order({ followUpsSent: MAX_AUTO_FOLLOW_UPS }), convOf(), business, now),
    'already followed up'
  );
  assert.equal(followUpSkipReason(order(), convOf({ mode: 'human' }), business, now), 'conversation is human');
  assert.equal(
    followUpSkipReason(order(), convOf(), { agent: { ...business.agent, followUpsEnabled: false } }, now),
    'follow-ups off'
  );
  assert.equal(
    followUpSkipReason(order(), convOf(), { agent: { ...business.agent, enabled: false } }, now),
    'agent off'
  );
  assert.equal(followUpSkipReason(order(), convOf({ lastInboundAt: hoursAgo(1) }), business, now), 'customer replied');
  assert.equal(followUpSkipReason(order(), convOf({ lastInboundAt: hoursAgo(30) }), business, now), 'window closed');
  assert.equal(followUpSkipReason(order(), null, business, now), 'no conversation');
});

test('follow-up wording carries the right payment details', () => {
  const paystack = buildFollowUpText(
    {
      items: [{ name: 'Ankara Wrap Dress', quantity: 2 }],
      total: 21500,
      currency: 'NGN',
      paymentMethod: 'paystack',
      paymentUrl: 'https://checkout.paystack.com/ref',
    },
    {}
  );
  assert.match(paystack, /2 × Ankara Wrap Dress/);
  assert.match(paystack, /₦21,500/);
  assert.match(paystack, /https:\/\/checkout\.paystack\.com\/ref/);

  const transfer = buildFollowUpText(
    {
      items: [{ name: 'Beaded Clutch', quantity: 1 }],
      total: 9500,
      currency: 'NGN',
      paymentMethod: 'bank_transfer',
      paymentReference: 'CLS-123',
      bankTransfer: { bankName: 'GTBank', accountName: "ADA'S CLOSET", accountNumber: '0123456789' },
    },
    {}
  );
  assert.match(transfer, /GTBank · ADA'S CLOSET · 0123456789/);
  assert.match(transfer, /CLS-123/);
});

test('WhatsApp template helpers: body, variable count, components', () => {
  const components = [
    { type: 'HEADER', format: 'IMAGE' },
    { type: 'BODY', text: 'Hi {{1}}, your order {{2}} is ready.' },
  ];
  assert.equal(templateBody(components), 'Hi {{1}}, your order {{2}} is ready.');
  assert.equal(templateVariableCount(templateBody(components)), 2);
  assert.equal(templateVariableCount('No variables here'), 0);

  assert.deepEqual(templateComponents({ bodyParams: ['Ada', ' '] }), [
    { type: 'body', parameters: [{ type: 'text', text: 'Ada' }] },
  ]);
  const withImage = templateComponents({ bodyParams: ['Ada'], headerImageUrl: 'https://x/img.jpg' });
  assert.equal(withImage.length, 2);
  assert.deepEqual(withImage[0], {
    type: 'header',
    parameters: [{ type: 'image', image: { link: 'https://x/img.jpg' } }],
  });
  assert.deepEqual(withImage[1], { type: 'body', parameters: [{ type: 'text', text: 'Ada' }] });
});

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

test('lists only approved WhatsApp templates in picker shape', async () => {
  const meta = fakeMeta({
    'GET /WABA1/message_templates': () => [
      200,
      {
        data: [
          {
            name: 'order_ready',
            status: 'APPROVED',
            language: 'en_US',
            category: 'UTILITY',
            components: [{ type: 'BODY', text: 'Hi {{1}}, ready!' }],
          },
          {
            name: 'draft_one',
            status: 'PENDING',
            language: 'en_US',
            category: 'UTILITY',
            components: [{ type: 'BODY', text: 'Hi' }],
          },
          {
            name: 'payment_reminder',
            status: 'APPROVED',
            language: 'en_GB',
            category: 'UTILITY',
            components: [{ type: 'BODY', text: 'Pay {{1}} for {{2}}' }],
          },
        ],
      },
    ],
  });
  try {
    const templates = await listWhatsAppTemplates({ businessAccountId: 'WABA1', accessToken: 'tok' });
    assert.deepEqual(
      templates.map((t) => [t.name, t.language, t.variables]),
      [
        ['order_ready', 'en_US', 1],
        ['payment_reminder', 'en_GB', 2],
      ]
    );
    assert.equal(meta.calls[0].path, '/WABA1/message_templates');
  } finally {
    meta.restore();
  }
});

test('live event bridge envelope round-trips and rejects noise', () => {
  const encoded = encodeBridgeMessage('biz-1', { type: 'order', id: 'o1' });
  assert.deepEqual(decodeBridgeMessage(encoded), { businessId: 'biz-1', event: { type: 'order', id: 'o1' } });
  assert.equal(decodeBridgeMessage('not json'), null);
  assert.equal(decodeBridgeMessage(JSON.stringify({ businessId: 'biz-1' })), null);
});

test('voice notes: data URL parsing and OpenAI-compatible transcription', async () => {
  const dataUrl = 'data:audio/ogg;base64,' + Buffer.from('fake-ogg').toString('base64');
  const parsed = parseDataUrl(dataUrl);
  assert.equal(parsed.mime, 'audio/ogg');
  assert.equal(parsed.buffer.toString(), 'fake-ogg');
  assert.equal(parseDataUrl('not a data url'), null);

  let seen;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), headers: init.headers, body: init.body };
    return new Response(JSON.stringify({ text: '  I want the red dress  ' }), { status: 200 });
  };
  try {
    const text = await transcribeAudioDataUrl(dataUrl);
    assert.equal(text, 'I want the red dress');
    assert.equal(seen.url, 'https://api.openai.com/v1/audio/transcriptions');
    assert.equal(seen.headers.Authorization, 'Bearer tr_test');
    assert.ok(seen.body instanceof FormData);
    assert.equal(seen.body.get('model'), 'whisper-1');
    assert.ok(seen.body.get('file') instanceof Blob);
    // Images are ignored, not sent to the transcription endpoint.
    assert.equal(await transcribeAudioDataUrl('data:image/png;base64,AAAA'), null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('birthday campaign helpers match all saved birthday formats in the business timezone', () => {
  for (const value of ['14 Mar', 'March 14', '14 March 1990', '03-14', '1990-03-14']) {
    assert.deepEqual(birthdayMonthDay(value), { month: 3, day: 14 }, value);
  }
  assert.equal(birthdayMonthDay('someday'), null);

  const parts = todayPartsInTz(new Date('2026-03-14T08:00:00Z'), 'Africa/Lagos');
  assert.deepEqual(parts, { year: 2026, month: 3, day: 14 });
  assert.equal(birthdayMatches('14 Mar', parts), true);
  assert.equal(birthdayMatches('15 Mar', parts), false);
  assert.deepEqual(birthdayParams({ name: 'Chioma Obi' }), ['Chioma']);
  assert.deepEqual(birthdayParams({ name: '' }), ['there']);
});

test('Money Brief WhatsApp helpers: phone normalising and template parameters', () => {
  assert.equal(normalizePhoneNumber('+234 801 234 5678'), '2348012345678');
  assert.deepEqual(briefTemplateParams({ name: 'Ada Bags' }, { date: '2026-03-14', summary: 'Good day' }), [
    'Ada Bags',
    '2026-03-14',
    'Good day',
  ]);
});

test('reply queue (memory driver) debounces bursts into one run', async () => {
  let runs = 0;
  setAgentRunner(async () => {
    runs++;
  });
  scheduleAgentReply('conv-debounce');
  scheduleAgentReply('conv-debounce');
  scheduleAgentReply('conv-debounce');
  await drainAgentQueue();
  assert.equal(runs, 1);
  scheduleAgentReply('conv-debounce');
  await drainAgentQueue();
  assert.equal(runs, 2);
});

test('sending a WhatsApp template posts the name, language and body parameters', async () => {
  const meta = fakeMeta({ 'POST /PN1/messages': () => [200, { messages: [{ id: 'wamid.t1' }] }] });
  try {
    const result = await sendWhatsAppTemplate({
      phoneNumberId: 'PN1',
      accessToken: 'tok',
      to: '2348011111111',
      name: 'order_ready',
      language: 'en_US',
      components: templateComponents({ bodyParams: ['Ada'] }),
    });
    assert.equal(result.externalId, 'wamid.t1');
    const body = meta.calls[0].body;
    assert.equal(body.type, 'template');
    assert.deepEqual(body.template, {
      name: 'order_ready',
      language: { code: 'en_US' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ada' }] }],
    });
  } finally {
    meta.restore();
  }
});
