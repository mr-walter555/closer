import { config } from '../config.js';
import { Brief, Business, Conversation, Customer, Message, Order } from '../models/index.js';
import { dayKey, formatMoney } from '../utils/money.js';
import { createAIClient } from './llm.js';
import { sendBriefToWhatsApp } from './briefWhatsApp.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('brief');

let client = null;
export function setBriefClient(c) {
  client = c;
}
function getClient() {
  if (!client && config.ai.apiKey) client = createAIClient();
  return client;
}

/** UTC offset (ms) of a timezone at a given instant. */
function tzOffset(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** [start, end) of a calendar day (YYYY-MM-DD) in a timezone. */
export function dayRange(day, timeZone) {
  const [y, m, d] = day.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d));
  const start = new Date(guess.getTime() - tzOffset(guess, timeZone));
  const nextGuess = new Date(Date.UTC(y, m - 1, d + 1));
  const end = new Date(nextGuess.getTime() - tzOffset(nextGuess, timeZone));
  return [start, end];
}

export function previousDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Add (or subtract) days to a YYYY-MM-DD calendar day. */
export function addDays(day, days) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Totals for a run of whole days ending yesterday (offset 0) or the same-length run before it
 * (offset 1), computed straight from orders and messages so the dashboard never waits for cron.
 */
export async function computeRangeStats(business, { days = 7, offset = 0, now = new Date() } = {}) {
  const tz = business.timezone || config.timezone;
  const endKey = dayKey(now, tz);
  const startKey = addDays(endKey, -days * (offset + 1));
  const [start] = dayRange(startKey, tz);
  const [end] = dayRange(endKey, tz);
  const inRange = { $gte: start, $lt: end };
  const b = business._id;

  const [paid, conversations, newCustomers, aiReplies, humanReplies, pending, paidByDay, pendingByDay] =
    await Promise.all([
      Order.find({ business: b, paidAt: inRange, status: { $in: ['paid', 'fulfilled'] } })
        .select('total')
        .lean(),
      Message.distinct('conversation', { business: b, direction: 'inbound', createdAt: inRange }),
      Customer.countDocuments({ business: b, createdAt: inRange }),
      Message.countDocuments({ business: b, sender: 'ai', createdAt: inRange }),
      Message.countDocuments({ business: b, sender: 'agent', createdAt: inRange }),
      Order.find({
        business: b,
        status: 'pending_payment',
        createdAt: { $gte: new Date(end.getTime() - 7 * 864e5), $lt: end },
      })
        .select('total')
        .lean(),
      Order.aggregate([
        { $match: { business: b, paidAt: inRange, status: { $in: ['paid', 'fulfilled'] } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: tz } },
            total: { $sum: '$total' },
          },
        },
      ]),
      Order.aggregate([
        { $match: { business: b, createdAt: inRange, status: 'pending_payment' } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tz } },
            total: { $sum: '$total' },
          },
        },
      ]),
    ]);

  const byDay = new Map();
  for (let i = 0; i < days; i++) {
    const date = addDays(startKey, i);
    byDay.set(date, { date, paid: 0, unpaid: 0 });
  }
  for (const row of paidByDay) if (byDay.has(row._id)) byDay.get(row._id).paid = row.total;
  for (const row of pendingByDay) if (byDay.has(row._id)) byDay.get(row._id).unpaid = row.total;

  return {
    revenue: paid.reduce((s, o) => s + o.total, 0),
    ordersPaid: paid.length,
    conversations: conversations.length,
    newCustomers,
    aiReplies,
    humanReplies,
    pendingValue: pending.reduce((s, o) => s + o.total, 0),
    pendingCount: pending.length,
    series: [...byDay.values()],
  };
}

export async function computeStats(business, day) {
  const tz = business.timezone || config.timezone;
  const [start, end] = dayRange(day, tz);
  const b = business._id;
  const inRange = { $gte: start, $lt: end };

  const [
    paid,
    created,
    newCustomers,
    inboundMessages,
    aiMessages,
    agentMessages,
    activeConvs,
    waitingHuman,
    pendingAll,
    topProducts,
  ] = await Promise.all([
    Order.find({ business: b, paidAt: inRange, status: { $in: ['paid', 'fulfilled'] } }),
    Order.countDocuments({ business: b, createdAt: inRange }),
    Customer.countDocuments({ business: b, createdAt: inRange }),
    Message.countDocuments({ business: b, direction: 'inbound', createdAt: inRange }),
    Message.countDocuments({ business: b, sender: 'ai', createdAt: inRange }),
    Message.countDocuments({ business: b, sender: 'agent', createdAt: inRange }),
    Message.distinct('conversation', { business: b, direction: 'inbound', createdAt: inRange }),
    Conversation.countDocuments({ business: b, mode: 'human' }),
    Order.find({
      business: b,
      status: 'pending_payment',
      createdAt: { $gte: new Date(end.getTime() - 7 * 864e5), $lt: end },
    }),
    Order.aggregate([
      { $match: { business: b, paidAt: inRange, status: { $in: ['paid', 'fulfilled'] } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.name',
          quantity: { $sum: '$items.quantity' },
          revenue: { $sum: { $multiply: ['$items.unitPrice', '$items.quantity'] } },
        },
      },
      { $sort: { revenue: -1 } },
      { $limit: 5 },
    ]),
  ]);

  const revenue = paid.reduce((s, o) => s + o.total, 0);
  const channelSplit = await Conversation.aggregate([
    { $match: { _id: { $in: activeConvs } } },
    { $group: { _id: '$channel', count: { $sum: 1 } } },
  ]);

  return {
    day,
    revenue,
    revenueText: formatMoney(revenue, business.currency),
    ordersPaid: paid.length,
    paymentLinksCreated: created,
    conversionRate: created ? Math.round((paid.length / created) * 100) : null,
    pendingPayments: { count: pendingAll.length, value: pendingAll.reduce((s, o) => s + o.total, 0) },
    newCustomers,
    conversations: activeConvs.length,
    channels: Object.fromEntries(channelSplit.map((c) => [c._id, c.count])),
    inboundMessages,
    aiReplies: aiMessages,
    humanReplies: agentMessages,
    waitingForHuman: waitingHuman,
    topProducts: topProducts.map((p) => ({ name: p._id, quantity: p.quantity, revenue: p.revenue })),
  };
}

function templateSummary(business, s, prev) {
  const delta = prev ? s.revenue - prev.revenue : null;
  const trend =
    delta === null
      ? ''
      : delta >= 0
        ? ` (up ${formatMoney(delta, business.currency)} on the day before)`
        : ` (down ${formatMoney(-delta, business.currency)} on the day before)`;
  const lines = [
    `Good morning! Yesterday ${business.name} made ${s.revenueText} from ${s.ordersPaid} paid order(s)${trend}.`,
    `${s.conversations} customer conversation(s), ${s.newCustomers} new customer(s). The AI sent ${s.aiReplies} replies; your team sent ${s.humanReplies}.`,
  ];
  if (s.topProducts.length) lines.push(`Best seller: ${s.topProducts[0].name} (${s.topProducts[0].quantity} sold).`);
  const todo = [];
  if (s.waitingForHuman) todo.push(`Reply to ${s.waitingForHuman} conversation(s) waiting for a human.`);
  if (s.pendingPayments.count)
    todo.push(
      `Follow up ${s.pendingPayments.count} unpaid link(s) worth ${formatMoney(s.pendingPayments.value, business.currency)}.`
    );
  if (todo.length) lines.push(`Today: ${todo.join(' ')}`);
  return lines.join('\n');
}

async function aiSummary(business, s, prev) {
  const c = getClient();
  if (!c) return null;
  const res = await c.messages.create({
    model: config.ai.briefModel,
    max_tokens: 500,
    system:
      'You write a short morning business brief for a Nigerian small-business owner, read on a phone. Plain text, no markdown headings. Max 120 words: one line on money, one on customers/conversations, then up to 3 concrete actions for today starting with "•". Use only the numbers given; do not invent anything.',
    messages: [
      {
        role: 'user',
        content: `Business: ${business.name} (currency ${business.currency})\nYesterday's stats: ${JSON.stringify(s)}\nDay before: ${JSON.stringify(prev || 'no data')}`,
      },
    ],
  });
  return (
    res.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim() || null
  );
}

/** Generate (or regenerate) the brief for a given day. Defaults to yesterday in the business timezone. */
export async function generateBrief(business, day) {
  const tz = business.timezone || config.timezone;
  const target = day || previousDay(dayKey(new Date(), tz));
  const stats = await computeStats(business, target);
  const prevBrief = await Brief.findOne({ business: business._id, date: previousDay(target) });
  const prev = prevBrief?.stats || (await computeStats(business, previousDay(target)));
  let summary = null;
  try {
    summary = await aiSummary(business, stats, prev);
  } catch (err) {
    log.warn({ err }, 'AI summary failed, using the template');
  }
  summary ||= templateSummary(business, stats, prev);
  return Brief.findOneAndUpdate(
    { business: business._id, date: target },
    { $set: { stats, summary } },
    { upsert: true, returnDocument: 'after' }
  );
}

export async function generateAllBriefs({ sendWhatsApp = false } = {}) {
  const businesses = await Business.find({});
  for (const b of businesses) {
    try {
      const brief = await generateBrief(b);
      if (sendWhatsApp && brief) {
        const result = await sendBriefToWhatsApp(b, brief);
        if (!result.sent) {
          log.warn({ businessId: String(b._id), reason: result.reason }, 'brief not sent to WhatsApp');
        }
      }
    } catch (err) {
      log.error({ err, businessId: String(b._id) }, 'brief failed');
    }
  }
}
