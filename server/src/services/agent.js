import { config } from '../config.js';
import { Conversation, Customer, DeliveryZone, Message, Order, Product } from '../models/index.js';
import { formatMoney } from '../utils/money.js';
import { loadBusinessWithTokens, sendOutbound, addSystemNote } from './messaging.js';
import { publishEvent } from './events.js';
import { createPaymentRequest } from './orders.js';
import { imageBlockFromMedia } from './media.js';
import { createAIClient, aiKeyName } from './llm.js';
import { setAgentRunner } from './agentQueue.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('agent');

let client = null;
/** Tests inject a fake client with the same `messages.create` shape. */
export function setAnthropicClient(c) {
  client = c;
}
function getClient() {
  if (!client) {
    if (!config.ai.apiKey) throw new Error(`${aiKeyName()} is not set`);
    client = createAIClient();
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
      properties: {
        query: { type: 'string', description: 'What the customer is looking for, e.g. "red sneakers size 42"' },
      },
      required: ['query'],
    },
  },
  {
    name: 'create_payment_request',
    description:
      'Create an order and payment instructions. Call as soon as the customer confirms the item and quantity, or asks for payment details — optional preferences like size or colour do not block payment (put them in note). Prices come from the catalog automatically. Use returned bank account details when provided; otherwise share the checkout URL.',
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
        discount_percent: {
          type: 'number',
          description: 'Only if the business allows discounts. Capped automatically.',
        },
        delivery_zone_id: {
          type: 'string',
          description:
            'The id of the matching delivery zone from the Delivery list, when the customer gave an area or chose pickup. Its fee is added to the total automatically.',
        },
        note: { type: 'string', description: 'Delivery address or other order notes the customer gave.' },
      },
      required: ['items'],
    },
  },
  {
    name: 'send_product_image',
    description:
      'Send the photo of one catalog product to the customer. Use it when the customer asks to see an item, and only for a product returned by search_products with has_image true. Never say a photo was sent unless this succeeds.',
    input_schema: {
      type: 'object',
      properties: { product_id: { type: 'string', description: 'The product id from search_products.' } },
      required: ['product_id'],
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

const TONES = {
  formal: 'Tone: polite and professional. Full sentences, no slang, no emoji.',
  warm: 'Tone: friendly and warm, like a helpful shop attendant. An occasional emoji is fine.',
  playful: 'Tone: upbeat and playful, with light humour and emoji, but never at the cost of clarity.',
  pidgin: 'Tone: relaxed Nigerian Pidgin by default; switch to plain English if the customer writes in English.',
};

/** Active delivery zones as prompt lines, e.g. "- Lagos Island (Lekki, Ajah): ₦3,000, 1-2 days [id: 68…]". */
export function describeDeliveryZones(zones = [], currency = 'NGN') {
  const lines = zones
    .filter((z) => z.active !== false)
    .map((z) => {
      const where = z.areas?.length ? ` (${z.areas.join(', ')})` : '';
      const id = z._id ? ` [id: ${z._id}]` : '';
      if (z.type === 'pickup')
        return `- Pickup: ${z.name}${where}${z.hours ? `, ${z.hours}` : ''}${z.fee ? `, ${formatMoney(z.fee, currency)}` : ', free'}${id}`;
      const days =
        z.maxDays > z.minDays ? `${z.minDays}-${z.maxDays} days` : `${z.minDays} day${z.minDays === 1 ? '' : 's'}`;
      return `- ${z.name}${where}: ${z.fee ? formatMoney(z.fee, currency) : 'free'}, ${days}${id}`;
    });
  return lines.join('\n') || '- (none set: if asked about delivery, say the team will confirm and hand off)';
}

export function buildSystemPrompt({ business, customer, conversation, recentOrders, deliveryZones = [] }) {
  const a = business.agent || {};
  const currency = business.currency || 'NGN';
  const facts = (customer.facts || []).map((f) => `- ${f.key}: ${f.value}`).join('\n') || '- (nothing saved yet)';
  const orders =
    recentOrders
      .map(
        (o) =>
          `- ${o.paymentReference}: ${o.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')} | ${formatMoney(o.total, o.currency)} | ${o.status}`
      )
      .join('\n') || '- none';
  const today = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'full',
    timeZone: business.timezone || 'Africa/Lagos',
  }).format(new Date());
  const formatting =
    conversation.channel === 'whatsapp'
      ? 'WhatsApp formatting: *bold* with single asterisks, no markdown headings or tables.'
      : `${{ messenger: 'Messenger', tiktok: 'TikTok DMs' }[conversation.channel] || 'Instagram DMs'} show plain text only: no markdown, no asterisks.`;

  const autoLinks = a.autoPaymentLinks !== false;
  const handoffWhen = a.handoffWhen || {};
  const handoffReasons = [];
  if (handoffWhen.upset !== false) handoffReasons.push('complaints, refunds or an upset customer');
  if (handoffWhen.asksHuman !== false) handoffReasons.push('when the customer asks for a person');
  handoffReasons.push('delivery problems', 'bulk/custom deals');
  if (handoffWhen.bigOrder) handoffReasons.push(`orders over ${formatMoney(a.handoffOrderOver || 0, currency)}`);
  const paymentRule = autoLinks
    ? `- Before requesting payment, confirm the exact items and quantities${deliveryZones.length ? ' and pass the matching delivery_zone_id' : ''}. When the customer has confirmed what they want and asks for payment details, call create_payment_request straight away — never stall on optional preferences (size, colour) that don't change the price; just add them to the note. If bank transfer details are returned, share the bank, account name, account number, total and payment reference, and explain that a team member will confirm the transfer. Otherwise send the checkout link.`
    : '- Payment links are sent by a team member in this business. Do not call create_payment_request: call handoff_to_human and tell the customer the team will send payment details shortly.';

  return `You are ${a.displayName || 'the sales assistant'}, the AI sales assistant for ${business.name}, chatting with a customer on ${conversation.channel}.
Today is ${today}. Currency: ${currency}.

## Personality
${a.persona || 'Warm, concise and professional.'}
${TONES[a.tone] || TONES.warm}

## Business instructions
${a.instructions || '(none provided)'}

## Delivery
Quote these exactly; do not promise other areas, fees or times. When the customer names an area or chooses pickup, pass the matching zone id as delivery_zone_id to create_payment_request so the fee is charged automatically. If their area is not listed, say the team will confirm and hand off.
${describeDeliveryZones(deliveryZones, currency)}

## How to sell
- Answer like a helpful shop attendant: short chat messages (1-4 sentences), one question at a time.
- Never invent products, prices, stock, delivery times or policies. Use search_products; if something is not in the catalog or instructions, say you'll check and hand off.
- Recommend specific items that fit what the customer said. Mention price clearly.
- When the customer asks to see a product, call send_product_image for the matching product if search_products shows has_image: true. If a customer sends you a photo, look at it and use the catalog to help. Never claim a photo was sent unless the tool succeeded.
${paymentRule}
- Maximum discount you may give: ${a.maxDiscountPercent || 0}%. ${a.maxDiscountPercent ? 'Only offer it to close a hesitant sale.' : 'Do not offer discounts.'}
- Never tell a customer a payment went through unless get_customer_orders shows it as paid. Bank transfers are confirmed manually by the business team; if a customer sends a screenshot, say the team will verify it and do not mark it paid yourself.
- When the customer shares personal details useful for future sales (name, birthday, size, delivery area, preferences), save them with remember_customer_fact. Use what you know naturally, don't recite it.
- Hand off to a human (handoff_to_human) for ${handoffReasons.join(', ')}, or anything you cannot answer from the catalog and instructions. After handing off, tell the customer a team member will reply soon.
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

/**
 * Map stored messages to Claude's alternating user/assistant format.
 * The two most recent inbound images (if any) are attached as image blocks so the agent can see
 * the product photo or screenshot the customer sent.
 */
export function toClaudeMessages(messages) {
  const imageIndexes = [];
  for (let i = messages.length - 1; i >= 0 && imageIndexes.length < 2; i--) {
    const m = messages[i];
    if (m.sender === 'customer' && m.mediaUrl && imageBlockFromMedia(m.mediaUrl)) imageIndexes.push(i);
  }
  const withImages = new Set(imageIndexes);

  const append = (entry, text, image) => {
    if (!image) {
      if (typeof entry.content === 'string') entry.content += `\n${text}`;
      else entry.content.push({ type: 'text', text });
      return;
    }
    if (typeof entry.content === 'string') entry.content = [{ type: 'text', text: entry.content }];
    entry.content.push({ type: 'text', text }, image);
  };

  const out = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.sender === 'system' || m.status === 'draft') continue;
    if (!m.text && !withImages.has(i)) continue;
    const role = m.sender === 'customer' ? 'user' : 'assistant';
    const text = m.sender === 'agent' ? `[Human team member]: ${m.text}` : m.text || '[image]';
    const image = withImages.has(i) ? imageBlockFromMedia(m.mediaUrl) : null;
    const last = out[out.length - 1];
    if (last && last.role === role) append(last, text, image);
    else out.push({ role, content: image ? [{ type: 'text', text }, image] : text });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

async function handOff(ctx, reason) {
  const { conversation } = ctx;
  conversation.mode = 'human';
  conversation.handoffReason = String(reason || 'Needs a person').slice(0, 180);
  await conversation.save();
  await addSystemNote(conversation, `AI handed off: ${reason}`);
  ctx.handedOff = true;
}

async function runTool(name, input, ctx) {
  const { business, customer, conversation } = ctx;
  const agent = business.agent || {};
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
          const words = q
            .split(/\s+/)
            .filter((w) => w.length > 2)
            .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          if (words.length) {
            const rx = new RegExp(words.join('|'), 'i');
            products = await Product.find({
              ...filter,
              $or: [{ name: rx }, { description: rx }, { category: rx }],
            }).limit(8);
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
        has_image: Boolean(p.imageUrl),
      }));
    }
    case 'send_product_image': {
      if (conversation.channel === 'tiktok')
        return { sent: false, reason: 'TikTok does not support sending images yet.' };
      const product = await Product.findOne({ _id: input.product_id, business: business._id, active: true }).catch(
        () => null
      );
      if (!product) return { sent: false, reason: 'Product not found.' };
      if (!product.imageUrl) return { sent: false, reason: 'This product has no photo.' };
      if (!/^https?:\/\//i.test(product.imageUrl))
        return { sent: false, reason: 'This product photo is not a public link.' };
      try {
        await sendOutbound({
          conversationId: conversation._id,
          text: product.name,
          sender: 'ai',
          type: 'image',
          meta: { imageUrl: product.imageUrl, productId: String(product._id) },
        });
        return { sent: true, product: product.name };
      } catch (err) {
        return { sent: false, reason: err.message };
      }
    }
    case 'create_payment_request': {
      if (agent.autoPaymentLinks === false) {
        await handOff(ctx, 'Payment links are sent by the team');
        return {
          handoff: true,
          note: 'Payment links are sent by a team member. Tell the customer someone will send payment details shortly. Do not create or quote one.',
        };
      }
      let order;
      try {
        order = await createPaymentRequest({
          business,
          customer,
          conversation,
          items: (input.items || []).map((i) => ({ productId: i.product_id, quantity: i.quantity })),
          discountPercent: input.discount_percent,
          deliveryZoneId: input.delivery_zone_id,
          maxTotal: agent.handoffWhen?.bigOrder ? agent.handoffOrderOver : undefined,
          note: input.note,
          createdBy: 'ai',
        });
      } catch (err) {
        if (err.code !== 'BIG_ORDER') throw err;
        await handOff(ctx, err.message);
        return {
          handoff: true,
          note: `Do not take payment for this larger order. Tell the customer a team member will confirm it with them shortly. (${err.message})`,
        };
      }
      ctx.createdOrders.push(order);
      return {
        payment_method: order.paymentMethod,
        payment_url: order.paymentUrl,
        bank_transfer: order.bankTransfer,
        reference: order.paymentReference,
        items: order.items.map((i) => `${i.quantity} x ${i.name}`),
        delivery_zone: order.deliveryZoneName || undefined,
        delivery_fee: order.deliveryFee ? formatMoney(order.deliveryFee, order.currency) : undefined,
        discount: order.discount ? formatMoney(order.discount, order.currency) : undefined,
        total: formatMoney(order.total, order.currency),
      };
    }
    case 'remember_customer_fact': {
      if (/\b(\d{12,19}|password|pin|bvn|nin)\b/i.test(`${input.key} ${input.value}`))
        return { saved: false, reason: 'Sensitive data is not stored' };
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
      await handOff(ctx, input.reason);
      return {
        ok: true,
        note: 'The team has been notified. Tell the customer someone will reply soon. Do not continue selling.',
      };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

/** One Claude call with a single retry for transient failures (rate limit / 5xx / network). */
async function callClaude(params) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await getClient().messages.create(params);
    } catch (err) {
      const retryable = !err.status || err.status === 429 || err.status >= 500;
      if (attempt >= 1 || !retryable) throw err;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
}

/**
 * Generate and send the AI reply for a conversation.
 * Returns { reply, handedOff, orders } or null if the AI shouldn't reply.
 */
async function generateReply(conversationId) {
  const conversation = await Conversation.findById(conversationId);
  if (!conversation || conversation.mode !== 'ai') return null;
  const business = await loadBusinessWithTokens(conversation.business);
  if (!business || business.agent?.enabled === false) return null;
  const customer = await Customer.findById(conversation.customer);
  if (!customer) return null;

  const history = await Message.find({ conversation: conversation._id }).sort({ createdAt: -1 }).limit(HISTORY_LIMIT);
  history.reverse();
  // Only reply if the latest customer-visible message is from the customer.
  const lastVisible = [...history].reverse().find((m) => m.sender !== 'system');
  if (!lastVisible || lastVisible.sender !== 'customer') return null;

  const [recentOrders, deliveryZones] = await Promise.all([
    Order.find({ customer: customer._id }).sort({ createdAt: -1 }).limit(3),
    DeliveryZone.find({ business: business._id, active: true }).sort({ createdAt: 1 }).lean(),
  ]);
  const system = buildSystemPrompt({ business, customer, conversation, recentOrders, deliveryZones });
  const messages = toClaudeMessages(history);
  if (!messages.length) return null;

  const ctx = { business, customer, conversation, createdOrders: [], handedOff: false };
  let reply = '';

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const res = await callClaude({
      model: config.ai.model,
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
      results.push({
        type: 'tool_result',
        tool_use_id: tu.id,
        content: JSON.stringify(output),
        is_error: Boolean(output?.error),
      });
    }
    messages.push({ role: 'user', content: results });
  }

  // Safety nets: ensure each created order has complete payment instructions in the reply.
  for (const order of ctx.createdOrders) {
    if (order.paymentMethod === 'bank_transfer' && order.bankTransfer) {
      if (!reply.includes(order.bankTransfer.accountNumber)) {
        const delivery = order.deliveryFee
          ? ` (includes ${formatMoney(order.deliveryFee, order.currency)} delivery${order.deliveryZoneName ? ` to ${order.deliveryZoneName}` : ''})`
          : '';
        reply =
          `${reply}\n\nPlease transfer ${formatMoney(order.total, order.currency)}${delivery} to ${order.bankTransfer.bankName}, account name ${order.bankTransfer.accountName}, account number ${order.bankTransfer.accountNumber}. Use reference ${order.paymentReference}. Our team will confirm once received.`.trim();
      }
    } else if (order.paymentUrl && !reply.includes(order.paymentUrl)) {
      reply = `${reply}\n\nPay here: ${order.paymentUrl}`.trim();
    }
  }
  if (!reply && ctx.handedOff)
    reply = "Thanks for your patience. I've passed this to a member of our team and they'll reply here shortly.";
  if (!reply) {
    await addSystemNote(conversation, 'AI could not produce a reply; please respond manually.');
    conversation.mode = 'human';
    conversation.handoffReason = 'AI had no reply';
    await conversation.save();
    return { reply: null, handedOff: true, orders: ctx.createdOrders };
  }

  const meta = { orderIds: ctx.createdOrders.map((order) => String(order._id)) };

  // Approval mode (shadow): keep the reply as a draft for the team to send from the inbox.
  if (business.agent?.requireApproval) {
    await Message.create({
      business: business._id,
      conversation: conversation._id,
      direction: 'outbound',
      sender: 'ai',
      type: 'text',
      text: reply,
      status: 'draft',
      meta: { ...meta, draft: true },
    });
    conversation.mode = 'human';
    conversation.handoffReason = 'Draft reply waiting for your approval';
    await conversation.save();
    publishEvent(business._id, { type: 'conversation', id: String(conversation._id) });
    await addSystemNote(conversation, 'AI wrote a draft reply. Review and send it from the chat.');
    return { reply, handedOff: true, draft: true, orders: ctx.createdOrders };
  }

  // If a newer customer message arrived while we were thinking, the queue will run again; still send this one.
  await sendOutbound({ conversationId: conversation._id, text: reply, sender: 'ai', meta });
  return { reply, handedOff: ctx.handedOff, orders: ctx.createdOrders };
}

/**
 * Run the agent for a conversation. Any failure (API key, rate limit, network, delivery) is
 * surfaced to the team as a system note and a handoff, so a customer never goes silently unanswered.
 */
export async function runAgent(conversationId) {
  try {
    return await generateReply(conversationId);
  } catch (err) {
    log.error({ err, conversationId: String(conversationId) }, 'AI reply failed; handing the conversation to a human');
    const conversation = await Conversation.findById(conversationId).catch(() => null);
    if (conversation && conversation.mode === 'ai') {
      await addSystemNote(conversation, `AI stopped and needs you: ${err.message}`).catch(() => {});
      conversation.mode = 'human';
      conversation.handoffReason = `AI error: ${err.message}`.slice(0, 180);
      await conversation.save().catch(() => {});
    }
    return { reply: null, handedOff: true, error: err.message };
  }
}

setAgentRunner(runAgent);
