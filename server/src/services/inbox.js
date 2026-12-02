import { Conversation, Customer, Message } from '../models/index.js';
import { addSystemNote } from './messaging.js';
import { scheduleAgentReply } from './agentQueue.js';

/**
 * Store one inbound customer message and, if the conversation is in AI mode, queue a reply.
 * `business` is a Business document. Returns { message, conversation, customer, duplicate }.
 */
export async function handleInbound({ business, channel, externalUserId, name, text, type = 'text', externalId, timestamp, mediaUrl, meta }) {
  if (externalId) {
    const dup = await Message.findOne({ business: business._id, externalId });
    if (dup) return { duplicate: true, message: dup };
  }

  const identityKey = `identities.${channel}`;
  const customer = await Customer.findOneAndUpdate(
    { business: business._id, [identityKey]: externalUserId },
    {
      $setOnInsert: { business: business._id, [identityKey]: externalUserId, ...(channel === 'whatsapp' ? { phone: `+${externalUserId}` } : {}) },
      $set: { lastSeenAt: new Date() },
    },
    { upsert: true, new: true }
  );
  if (name && !customer.name) {
    customer.name = name;
    await customer.save();
  }

  const at = timestamp || new Date();
  const preview = (text || `[${type}]`).slice(0, 140);
  const conversation = await Conversation.findOneAndUpdate(
    { business: business._id, customer: customer._id, channel },
    {
      $setOnInsert: { business: business._id, customer: customer._id, channel },
      $set: { lastMessageAt: at, lastInboundAt: at, lastMessagePreview: preview },
      $inc: { unread: 1 },
    },
    { upsert: true, new: true }
  );

  if (conversation.mode === 'closed') {
    conversation.mode = 'ai';
    await conversation.save();
  }

  const message = await Message.create({
    business: business._id,
    conversation: conversation._id,
    direction: 'inbound',
    sender: 'customer',
    type,
    text,
    mediaUrl,
    externalId,
    status: 'received',
    meta,
  });

  // Keyword-based handoff before the AI even sees the message.
  const keywords = business.agent?.handoffKeywords || [];
  const hit = conversation.mode === 'ai' && keywords.find((k) => k && new RegExp(`\\b${escapeRegex(k)}\\b`, 'i').test(text || ''));
  if (hit) {
    conversation.mode = 'human';
    conversation.handoffReason = `Customer mentioned "${hit}"`;
    await conversation.save();
    await addSystemNote(conversation, `Handed to a human: customer mentioned "${hit}".`);
  }

  if (conversation.mode === 'ai' && business.agent?.enabled !== false) {
    scheduleAgentReply(conversation._id);
  }

  return { message, conversation, customer, duplicate: false };
}

/** A message the business sent from the native app (Instagram echo). Treat as a human reply and pause the AI. */
export async function handleEcho({ business, channel, externalUserId, text, externalId, timestamp }) {
  if (externalId && (await Message.exists({ business: business._id, externalId }))) return null; // our own send
  const customer = await Customer.findOne({ business: business._id, [`identities.${channel}`]: externalUserId });
  if (!customer) return null;
  const conversation = await Conversation.findOne({ business: business._id, customer: customer._id, channel });
  if (!conversation) return null;
  await Message.create({
    business: business._id,
    conversation: conversation._id,
    direction: 'outbound',
    sender: 'agent',
    text,
    externalId,
    status: 'sent',
    meta: { fromNativeApp: true },
  });
  conversation.lastMessageAt = timestamp || new Date();
  conversation.lastMessagePreview = (text || '').slice(0, 140);
  if (conversation.mode === 'ai') {
    conversation.mode = 'human';
    conversation.handoffReason = 'A team member replied from the Instagram app';
  }
  await conversation.save();
  return conversation;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
