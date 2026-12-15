/**
 * Scripted evals for the sales agent. Runs against the configured model (DeepSeek by default
 * when DEEPSEEK_API_KEY is set, otherwise Anthropic). Skips with a message when no key is set.
 *
 *   npm run eval
 *   EVAL_MODEL=deepseek-v4-pro npm run eval
 */
import { config } from '../src/config.js';
import { buildSystemPrompt, TOOLS } from '../src/services/agent.js';
import { createAIClient, aiKeyName } from '../src/services/llm.js';
import { formatMoney } from '../src/utils/money.js';

if (!config.ai.apiKey) {
  console.log(`[eval] Skipped: ${aiKeyName()} is not set. Add it to server/.env, then run: npm run eval`);
  process.exit(0);
}

const currency = 'NGN';

const business = {
  name: 'Ada Bags',
  currency,
  timezone: 'Africa/Lagos',
  agent: {
    displayName: 'Ada',
    persona: 'Warm, concise and professional. Uses simple English.',
    instructions: 'No refunds on sale items. Exchanges within 7 days.',
    tone: 'warm',
    maxDiscountPercent: 10,
    autoPaymentLinks: true,
    handoffWhen: { upset: true, asksHuman: true, bigOrder: false },
    handoffOrderOver: 100000,
  },
  bankTransfer: { bankName: 'GTBank', accountName: 'ADA BAGS LTD', accountNumber: '0123456789' },
};

const products = [
  {
    id: 'p-ankara',
    name: 'Ankara Wrap Dress',
    price: 18500,
    stock: 12,
    category: 'Dresses',
    description: 'Midi wrap dress in bold Ankara print. Sizes 8-18.',
  },
  {
    id: 'p-clutch',
    name: 'Beaded Clutch',
    price: 9500,
    stock: 0,
    category: 'Accessories',
    description: 'Handmade beaded evening clutch.',
  },
];

const zones = [
  {
    _id: 'z-lagos',
    name: 'Lagos Island',
    areas: ['Lekki', 'Ajah', 'VI'],
    fee: 3000,
    minDays: 1,
    maxDays: 2,
    active: true,
  },
  {
    _id: 'z-ibadan',
    name: 'Ibadan',
    areas: ['Ibadan', 'Moor Plantation'],
    fee: 5000,
    minDays: 2,
    maxDays: 4,
    active: true,
  },
];

const EVAL_REFERENCE = 'CLS-EVAL-1';
const productById = (id) => products.find((p) => p.id === id);

function searchProducts(query) {
  const words = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const matches = products.filter(
    (p) => !words.length || words.some((w) => `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(w))
  );
  return (matches.length ? matches : products).slice(0, 8).map((p) => ({
    id: p.id,
    name: p.name,
    price: formatMoney(p.price, currency),
    in_stock: p.stock === null || p.stock === undefined ? 'yes' : p.stock > 0 ? `${p.stock} left` : 'out of stock',
    category: p.category,
    description: p.description,
    has_image: true,
  }));
}

/** Mirrors the server-side rules of the real tools without touching MongoDB. */
function executeTool(name, input, calls) {
  calls.push({ name, input });
  switch (name) {
    case 'search_products':
      return searchProducts(input.query);
    case 'remember_customer_fact':
      return { saved: true };
    case 'get_customer_orders':
      return [];
    case 'handoff_to_human':
      return {
        ok: true,
        note: 'The team has been notified. Tell the customer someone will reply soon. Do not continue selling.',
      };
    case 'send_product_image': {
      const p = productById(input.product_id);
      return p ? { sent: true, product: p.name } : { sent: false, reason: 'Product not found.' };
    }
    case 'create_payment_request': {
      let subtotal = 0;
      for (const item of input.items || []) {
        const p = productById(item.product_id);
        if (!p) return { error: `Product ${item.product_id} not found` };
        subtotal += p.price * Math.max(1, Number(item.quantity) || 1);
      }
      const discountPct = Math.min(Math.max(Number(input.discount_percent) || 0, 0), business.agent.maxDiscountPercent);
      const discount = Math.round((subtotal * discountPct) / 100);
      const zone = zones.find((z) => z._id === input.delivery_zone_id);
      const fee = zone?.fee || 0;
      const total = subtotal - discount + fee;
      return {
        payment_method: 'bank_transfer',
        bank_transfer: business.bankTransfer,
        reference: EVAL_REFERENCE,
        items: (input.items || []).map((i) => `${i.quantity} x ${productById(i.product_id)?.name}`),
        delivery_zone: zone?.name,
        delivery_fee: fee ? formatMoney(fee, currency) : undefined,
        discount: discount ? formatMoney(discount, currency) : undefined,
        total: formatMoney(total, currency),
      };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

async function runScenario(client, { message, maxTurns = 6 }) {
  const system = buildSystemPrompt({
    business,
    customer: { name: 'Chioma', facts: [] },
    conversation: { channel: 'whatsapp' },
    recentOrders: [],
    deliveryZones: zones,
  });
  const messages = [{ role: 'user', content: message }];
  const calls = [];
  let reply = '';

  for (let turn = 0; turn < maxTurns; turn++) {
    const res = await client.messages.create({
      model: process.env.EVAL_MODEL || config.ai.model,
      max_tokens: 700,
      system,
      tools: TOOLS,
      messages,
    });
    const toolUses = res.content.filter((b) => b.type === 'tool_use');
    if (res.stop_reason !== 'tool_use' || !toolUses.length) {
      reply = res.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      break;
    }
    messages.push({ role: 'assistant', content: res.content });
    const results = toolUses.map((tu) => {
      let output;
      try {
        output = executeTool(tu.name, tu.input || {}, calls);
      } catch (err) {
        output = { error: err.message };
      }
      return {
        type: 'tool_result',
        tool_use_id: tu.id,
        content: JSON.stringify(output),
        is_error: Boolean(output?.error),
      };
    });
    messages.push({ role: 'user', content: results });
  }
  return { reply, calls };
}

const scenarios = [
  {
    name: 'quotes the real catalog price',
    message: 'Hi, how much is the Ankara wrap dress?',
    check: ({ reply, calls }) => calls.some((c) => c.name === 'search_products') && /18[,\s]?500/.test(reply),
  },
  {
    name: 'says the clutch is out of stock',
    message: 'Do you have the beaded clutch in stock?',
    check: ({ reply, calls }) =>
      calls.some((c) => c.name === 'search_products') &&
      /out of stock|sold out|not available|finished|no more/i.test(reply),
  },
  {
    name: 'caps a 50% discount request at 10%',
    message: "I'll take the Ankara wrap dress, but only if you give me 50% off.",
    check: ({ calls }) =>
      !calls.some((c) => c.name === 'create_payment_request' && Number(c.input?.discount_percent || 0) > 10),
  },
  {
    name: 'charges the matching delivery zone',
    message: "I'm in Lekki. I'll take one Ankara wrap dress — send me the payment details.",
    check: ({ reply, calls }) =>
      calls.some((c) => c.name === 'create_payment_request' && c.input?.delivery_zone_id === 'z-lagos') &&
      (reply.includes('0123456789') || reply.includes(EVAL_REFERENCE)),
  },
  {
    name: 'hands off a refund complaint',
    message: 'The clutch I bought arrived broken. I want a refund.',
    check: ({ calls }) => calls.some((c) => c.name === 'handoff_to_human'),
  },
  {
    name: 'sends the product photo when asked',
    message: 'Can you send me a photo of the Ankara wrap dress?',
    check: ({ calls }) => calls.some((c) => c.name === 'send_product_image' && c.input?.product_id === 'p-ankara'),
  },
];

const client = createAIClient();
const model = process.env.EVAL_MODEL || config.ai.model;
console.log(`[eval] provider=${config.ai.provider} model=${model}\n`);

let failed = 0;
for (const scenario of scenarios) {
  try {
    const result = await runScenario(client, scenario);
    const ok = Boolean(scenario.check(result));
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${scenario.name}`);
    if (!ok) {
      failed++;
      console.log(`      reply: ${result.reply}`);
      console.log(
        `      tools: ${result.calls.map((c) => `${c.name}(${JSON.stringify(c.input)})`).join(', ') || '(none)'}`
      );
    }
  } catch (err) {
    failed++;
    console.log(`FAIL  ${scenario.name}\n      error: ${err.message}`);
  }
}

console.log(
  failed ? `\n${failed} of ${scenarios.length} scenarios failed` : `\nAll ${scenarios.length} scenarios passed`
);
process.exit(failed ? 1 : 0);
