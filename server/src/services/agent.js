import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { Conversation, Customer, Message, Order, Product } from '../models/index.js';
import { formatMoney } from '../utils/money.js';
import { loadBusinessWithTokens, sendOutbound, addSystemNote } from './messaging.js';
import { createPaymentLink } from './orders.js';
import { setAgentRunner } from './agentQueue.js';

let client = null;
/** Tests inject a fake client with the same `messages.create` shape. */
export function setAnthropicClient(c) {
  client = c;
}
function getClient() {
  if (!client) {
    if (!config.anthropic.apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
    client = new Anthropic({ apiKey: config.anthropic.apiKey });
  }
  return client;
}

const MAX_TURNS = 6;
const HISTORY_LIMIT = 30;

export const TOOLS = [
  {
    name: 'search_products',
    description:
      'Search the catalog. Always use this before quoting a price or confirming availability. Returns id, name, price, stock and description. Use an empty query to list popular items.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'What the customer is looking for, e.g. "red sneakers size 42"' } },
      required: ['query'],
    },
  },
  {
    name: 'create_payment_link',
    description:
      'Create an order and a secure Paystack payment link. Only call after the customer has clearly confirmed the exact items and quantities. Prices come from the catalog automatically. Put the returned URL in your reply.',
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              product_id: { type: 'string' },
              quantity: { type: 'integer', minimum: 1 },
            },
            required: ['product_id', 'quantity'],
          },
        },
        discount_percent: { type: 'number', description: 'Only if the business allows discounts. Capped automatically.' },
        note: { type: 'string', description: 'Delivery address or other order notes the customer gave.' },
      },
      required: ['items'],
    },
  },
  {
    name: 'remember_customer_fact',
    description:
      'Save something useful the customer told you about themselves so future conversations are personal: name, birthday (MM-DD or YYYY-MM-DD), email, delivery_area, size, preferences, occasion. Do not store passwords, card numbers or ID numbers.',
    input_schema: {
      type: 'object',
      properties: { key: { type: 'string' }, value: { type: 'string' } },
      required: ['key', 'value'],
    },
  },
  {
    name: 'get_customer_orders',
    description: "Look up this customer's recent orders and payment status.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'handoff_to_human',
    description:
      'Pass the conversation to a human team member and stop replying automatically. Use for complaints, refunds, angry customers, custom deals, anything you cannot answer from the catalog and instructions, or when the customer asks for a person.',
    input_schema: {
      type: 'object',
      properties: { reason: { type: 'string', description: 'Short note for the team' } },
      required: ['reason'],
    },
  },
];

export function buildSystemPrompt({ business, customer, conversation, recentOrders }) {
  const a = business.agent || {};
  const facts = (customer.facts || []).map((f) => `- ${f.key}: ${f.value}`).join('\n') || '- (nothing saved yet)';
  const orders =
    recentOrders
      .map((o) => `- ${o.paymentReference}: ${o.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')} | ${formatMoney(o.total, o.currency)} | ${o.status}`)
      .join('\n') || '- none';
  const today = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: business.timezone || 'Africa/Lagos' }).format(new Date());
  const formatting =
    conversation.channel === 'whatsapp'
      ? 'WhatsApp formatting: *bold* with single asterisks, no markdown headings or tables.'
      : 'Instagram DMs show plain text only: no markdown, no asterisks.';

  return `You are ${a.displayName || 'the sales assistant'}, the AI sales assistant for ${business.name}, chatting with a customer on ${conversation.channel}.
Today is ${today}. Currency: ${business.currency || 'NGN'}.

## Personality
${a.persona || 'Warm, concise and professional.'}

## Business instructions
${a.instructions || '(none provided)'}

## How to sell
- Answer like a helpful shop attendant: short chat messages (1-4 sentences), one question at a time.
- Never invent products, prices, stock, delivery times or policies. Use search_products; if something is not in the catalog or instructions, say you'll check and hand off.
- Recommend specific items that fit what the customer said. Mention price clearly.
- Before creating a payment link, confirm the exact items and quantities. Then call create_payment_link and send the link with the total.
- Maximum discount you may give: ${a.maxDiscountPercent || 0}%. ${a.maxDiscountPercent ? 'Only offer it to close a hesitant sale.' : 'Do not offer discounts.'}
- Payments are confirmed automatically by Paystack. Never tell a customer a payment went through unless get_customer_orders shows it as paid. If they send a bank-transfer screenshot, hand off.
- When the customer shares personal details useful for future sales (name, birthday, size, delivery area, preferences), save them with remember_customer_fact. Use what you know naturally, don't recite it.
- Hand off to a human (handoff_to_human) for complaints, refunds, delivery problems, bulk/custom deals, or if the customer asks for a person. After handing off, tell the customer a team member will reply soon.
- If asked, say honestly that you are an AI assistant for ${business.name}.
- Reply in the customer's language or style (English or Nigerian Pidgin are both fine).
- ${formatting}

## This customer
Name: ${customer.name || 'unknown'}
Saved details:
${facts}
Recent orders:
${orders}`;
}

/** Map stored messages to Claude's alternating user/assistant format. */
export function toClaudeMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (m.sender === 'system' || !m.text) continue;
    const role = m.sender === 'customer' ? 'user' : 'assistant';
    const text = m.sender === 'agent' ? `[Human team member]: ${m.text}` : m.text;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += `\n${text}`;
    else out.push({ role, content: text });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

async function runTool(name, input, ctx) {
  const { business, customer, conversation } = ctx;
  switch (name) {
    case 'search_products': {
      const q = (input.query || '').trim();
      const filter = { business: business._id, active: true };
      let products = [];
      if (q) {
        products = await Product.find({ ...filter, $text: { $search: q } }, { score: { $meta: 'textScore' } })
          .sort({ score: { $meta: 'textScore' } })
          .limit(8)
          .catch(() => []);
        if (!products.length) {
          const words = q.split(/\s+/).filter((w) => w.length > 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          if (words.length) {
            const rx = new RegExp(words.join('|'), 'i');
            products = await Product.find({ ...filter, $or: [{ name: rx }, { description: rx }, { category: rx }] }).limit(8);
          }
        }
      }
      if (!products.length) products = await Product.find(filter).sort({ updatedAt: -1 }).limit(8);
      return products.map((p) => ({
        id: String(p._id),
        name: p.name,
        price: formatMoney(p.price, business.currency),
        in_stock: p.stock === null || p.stock === undefined ? 'yes' : p.stock > 0 ? `${p.stock} left` : 'out of stock',
        category: p.category,
        description: p.description?.slice(0, 300),
      }));
    }
    case 'create_payment_link': {
      const order = await createPaymentLink({
        business,
        customer,
        conversation,
        items: (input.items || []).map((i) => ({ productId: i.product_id, quantity: i.quantity })),
        discountPercent: input.discount_percent,
        note: input.note,
        createdBy: 'ai',
      });
      ctx.createdOrders.push(order);
      return {
        payment_url: order.paymentUrl,
        reference: order.paymentReference,
        items: order.items.map((i) => `${i.quantity} x ${i.name}`),
        discount: order.discount ? formatMoney(order.discount, order.currency) : undefined,
        total: formatMoney(order.total, order.currency),
      };
    }
    case 'remember_customer_fact': {
      if (/\b(\d{12,19}|password|pin|bvn|nin)\b/i.test(`${input.key} ${input.value}`)) return { saved: false, reason: 'Sensitive data is not stored' };
      customer.setFact(String(input.key), String(input.value), 'ai');
      await customer.save();
      return { saved: true };
    }
    case 'get_customer_orders': {
      const orders = await Order.find({ customer: customer._id }).sort({ createdAt: -1 }).limit(5);
      return orders.map((o) => ({
        reference: o.paymentReference,
        items: o.items.map((i) => `${i.quantity} x ${i.name}`),
        total: formatMoney(o.total, o.currency),
        status: o.status,
        payment_url: o.status === 'pending_payment' ? o.paymentUrl : undefined,
        created: o.createdAt,
      }));
    }
    case 'handoff_to_human': {
      conversation.mode = 'human';
      conversation.handoffReason = input.reason;
      await conversation.save();
      await addSystemNote(conversation, `AI handed off: ${input.reason}`);
      ctx.handedOff = true;
      return { ok: true, note: 'The team has been notified. Tell the customer someone will reply soon. Do not continue selling.' };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

/**
 * Generate and send the AI reply for a conversation.
 * Returns { reply, handedOff, orders } or null if the AI shouldn't reply.
 */
export async function runAgent(conversationId) {
  const conversation = await Conversation.findById(conversationId);
  if (!conversation || conversation.mode !== 'ai') return null;
  const business = await loadBusinessWithTokens(conversation.business);
  if (!business || business.agent?.enabled === false) return null;
  const customer = await Customer.findById(conversation.customer);

  const history = await Message.find({ conversation: conversation._id }).sort({ createdAt: -1 }).limit(HISTORY_LIMIT);
  history.reverse();
  // Only reply if the latest customer-visible message is from the customer.
  const lastVisible = [...history].reverse().find((m) => m.sender !== 'system');
  if (!lastVisible || lastVisible.sender !== 'customer') return null;

  const recentOrders = await Order.find({ customer: customer._id }).sort({ createdAt: -1 }).limit(3);
  const system = buildSystemPrompt({ business, customer, conversation, recentOrders });
  const messages = toClaudeMessages(history);
  if (!messages.length) return null;

  const ctx = { business, customer, conversation, createdOrders: [], handedOff: false };
  let reply = '';

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const res = await getClient().messages.create({
      model: config.anthropic.model,
      max_tokens: 1024,
      system,
      tools: TOOLS,
      messages,
    });
    const textParts = res.content.filter((b) => b.type === 'text').map((b) => b.text);
    const toolUses = res.content.filter((b) => b.type === 'tool_use');

    if (res.stop_reason !== 'tool_use' || !toolUses.length) {
      reply = textParts.join('\n').trim();
      break;
    }

    messages.push({ role: 'assistant', content: res.content });
    const results = [];
    for (const tu of toolUses) {
      let output;
      try {
        output = await runTool(tu.name, tu.input || {}, ctx);
      } catch (err) {
        output = { error: err.message };
      }
      results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(output), is_error: Boolean(output?.error) });
    }
    messages.push({ role: 'user', content: results });
  }

  // Safety nets: always include a created payment link, and always answer after a handoff.
  for (const order of ctx.createdOrders) {
    if (!reply.includes(order.paymentUrl)) reply = `${reply}\n\nPay here: ${order.paymentUrl}`.trim();
  }
  if (!reply && ctx.handedOff) reply = "Thanks for your patience. I've passed this to a member of our team and they'll reply here shortly.";
  if (!reply) {
    await addSystemNote(conversation, 'AI could not produce a reply; please respond manually.');
    conversation.mode = 'human';
    conversation.handoffReason = 'AI had no reply';
    await conversation.save();
    return { reply: null, handedOff: true, orders: ctx.createdOrders };
  }

  // If a newer customer message arrived while we were thinking, the queue will run again; still send this one.
  await sendOutbound({ conversationId: conversation._id, text: reply, sender: 'ai' });
  return { reply, handedOff: ctx.handedOff, orders: ctx.createdOrders };
}

setAgentRunner(runAgent);
