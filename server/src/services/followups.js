import { Business, Conversation, Order } from '../models/index.js';
import { formatMoney } from '../utils/money.js';
import { addSystemNote, sendOutbound } from './messaging.js';
import { publishEvent } from './events.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('followups');

/** One automatic reminder per unpaid link; a team member can still send more by hand. */
export const MAX_AUTO_FOLLOW_UPS = 1;

const HOUR = 60 * 60 * 1000;
const time = (d) => (d ? new Date(d).getTime() : 0);

/** Friendly reminder with the payment link / bank details. Pure, so the wording is unit-tested. */
export function buildFollowUpText(order, business = {}) {
  const items = (order.items || []).map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ''}${i.name}`).join(', ');
  const currency = order.currency || business.currency || 'NGN';
  const total = formatMoney(order.total, currency);
  const intro = `Hi! Just a gentle reminder about your order${items ? ` (${items})` : ''} — ${total}.`;
  if (order.paymentMethod === 'bank_transfer' && order.bankTransfer?.accountNumber) {
    const bank = order.bankTransfer;
    return `${intro}\nPlease transfer to ${bank.bankName} · ${bank.accountName} · ${bank.accountNumber}${order.paymentReference ? `, using reference ${order.paymentReference}` : ''}.\nLet us know once you've paid!`;
  }
  if (order.paymentUrl) return `${intro}\nYou can complete payment here: ${order.paymentUrl}`;
  return `${intro}\nLet us know if you need any help completing payment.`;
}

/**
 * Pure check: why (if at all) this order should not get an automated follow-up right now.
 * Returns null when it is due.
 */
export function followUpSkipReason(order, conversation, business, now = new Date()) {
  if (!order || order.status !== 'pending_payment') return 'not pending';
  if ((order.followUpsSent || 0) >= MAX_AUTO_FOLLOW_UPS) return 'already followed up';
  if (!conversation) return 'no conversation';
  if (conversation.mode !== 'ai') return `conversation is ${conversation.mode}`;
  const agent = business?.agent || {};
  if (agent.enabled === false) return 'agent off';
  if (agent.followUpsEnabled === false) return 'follow-ups off';

  const hours = Math.max(1, Number(agent.followUpAfterHours) || 4);
  const createdAt = time(order.createdAt);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!createdAt || nowMs - createdAt < hours * HOUR) return 'not due yet';

  // A customer reply after the link was sent means the ball is in our court, not theirs.
  if (conversation.lastInboundAt && time(conversation.lastInboundAt) > createdAt) return 'customer replied';
  // Can't send a free-form message after the channel's window closes.
  if (typeof conversation.windowOpen === 'function' && !conversation.windowOpen(nowMs)) return 'window closed';
  return null;
}

async function recordFollowUp(order, conversation, message) {
  order.followUpsSent = (order.followUpsSent || 0) + 1;
  order.lastFollowUpAt = new Date();
  await order.save();
  await addSystemNote(conversation, `Follow-up sent for unpaid order ${order.paymentReference || order._id}`);
  publishEvent(order.business, {
    type: 'order',
    id: String(order._id),
    conversationId: conversation?._id ? String(conversation._id) : undefined,
  });
  return message;
}

/** Send one follow-up now (the team pressed the button). sendOutbound enforces the channel window. */
export async function sendOrderFollowUp({ order, business, conversation, sender = 'agent', agentId }) {
  if (!order || order.status !== 'pending_payment') throw new Error('Only unpaid orders can be followed up');
  if (!conversation) throw new Error('This order has no conversation to message');
  const text = buildFollowUpText(order, business);
  const message = await sendOutbound({
    conversationId: conversation._id,
    text,
    sender,
    agentId,
    type: 'payment_reminder',
    meta: { orderId: String(order._id), followUp: true },
  });
  await recordFollowUp(order, conversation, message);
  return message;
}

/**
 * Cron entry point: send due reminders for unpaid payment links.
 * Loads pending orders once, then checks each against its conversation + business settings.
 */
export async function runFollowUps({ now = new Date() } = {}) {
  const candidates = await Order.find({
    status: 'pending_payment',
    $or: [{ followUpsSent: { $exists: false } }, { followUpsSent: { $lt: MAX_AUTO_FOLLOW_UPS } }],
  })
    .sort({ createdAt: 1 })
    .limit(500);

  const businessIds = [...new Set(candidates.map((o) => String(o.business)))];
  const conversations = await Conversation.find({
    _id: { $in: candidates.map((o) => o.conversation).filter(Boolean) },
  });
  const conversationById = new Map(conversations.map((c) => [String(c._id), c]));

  const summary = { checked: candidates.length, sent: 0, skipped: 0, failed: 0 };
  if (!candidates.length) return summary;

  const businesses = await Business.find({ _id: { $in: businessIds } }).select('agent currency');
  const businessById = new Map(businesses.map((b) => [String(b._id), b]));

  for (const order of candidates) {
    const business = businessById.get(String(order.business));
    const conversation = order.conversation ? conversationById.get(String(order.conversation)) : null;
    if (followUpSkipReason(order, conversation, business, now)) {
      summary.skipped++;
      continue;
    }
    try {
      await sendOrderFollowUp({ order, business, conversation, sender: 'ai' });
      summary.sent++;
    } catch (err) {
      summary.failed++;
      log.warn({ err, orderId: String(order._id) }, 'follow-up not sent');
    }
  }
  return summary;
}
