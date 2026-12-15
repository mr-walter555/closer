import { Conversation, Customer, Message } from '../models/index.js';
import { isDuplicateKeyError } from '../models/Message.js';
import { addSystemNote } from './messaging.js';
import { publishEvent } from './events.js';
import { scheduleAgentReply } from './agentQueue.js';
import { transcribeAudioDataUrl } from './transcribe.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('transcribe');

/**
 * Store one inbound customer message and, if the conversation is in AI mode, queue a reply.
 * `business` is a Business document. Returns { message, conversation, customer, duplicate }.
 */
export async function handleInbound({
  business,
  channel,
  externalUserId,
  name,
  text,
  type = 'text',
  externalId,
  timestamp,
  mediaUrl,
  meta,
  threadId,
}) {
  if (externalId) {
    const dup = await Message.findOne({ business: business._id, externalId });
    if (dup) return { duplicate: true, message: dup };
  }

  const identityKey = `identities.${channel}`;
  const customer = await Customer.findOneAndUpdate(
    { business: business._id, [identityKey]: externalUserId },
    {
      $setOnInsert: {
        business: business._id,
        [identityKey]: externalUserId,
        ...(channel === 'whatsapp' ? { phone: `+${externalUserId}` } : {}),
      },
      $set: { lastSeenAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' }
  );
  if (name && !customer.name) {
    customer.name = name;
    await customer.save();
  }

  // Voice notes: turn the saved audio into text when transcription is configured, so the AI (and the team) can read it.
  let bodyText = text;
  let messageMeta = meta;
  if (type === 'audio' && mediaUrl && !meta?.transcript) {
    try {
      const transcript = await transcribeAudioDataUrl(mediaUrl);
      if (transcript) {
        bodyText = `🎤 ${transcript}`;
        messageMeta = { ...(meta || {}), transcript };
      }
    } catch (err) {
      log.warn({ err }, 'voice note transcription failed');
    }
  }

  const at = timestamp || new Date();
  const preview = (bodyText || `[${type}]`).slice(0, 140);
  const conversation = await Conversation.findOneAndUpdate(
    { business: business._id, customer: customer._id, channel },
    {
      $setOnInsert: { business: business._id, customer: customer._id, channel },
      $set: {
        lastMessageAt: at,
        lastInboundAt: at,
        lastMessagePreview: preview,
        ...(threadId ? { externalThreadId: threadId } : {}),
      },
      $inc: { unread: 1 },
    },
    { upsert: true, returnDocument: 'after' }
  );

  if (conversation.mode === 'closed') {
    conversation.mode = 'ai';
    await conversation.save();
  }

  let message;
  try {
    message = await Message.create({
      business: business._id,
      conversation: conversation._id,
      direction: 'inbound',
      sender: 'customer',
      type,
      text: bodyText,
      mediaUrl,
      externalId,
      status: 'received',
      meta: messageMeta,
    });
  } catch (err) {
    if (!externalId || !isDuplicateKeyError(err)) throw err;
    // A concurrent retry of the same webhook stored it first: undo our unread bump and stop here
    // (no second AI reply, no extra live event).
    await Conversation.updateOne({ _id: conversation._id, unread: { $gt: 0 } }, { $inc: { unread: -1 } });
    return { duplicate: true, message: await Message.findOne({ business: business._id, externalId }) };
  }

  // Keyword-based handoff before the AI even sees the message.
  const keywords = business.agent?.handoffKeywords || [];
  const hit =
    conversation.mode === 'ai' &&
    keywords.find((k) => k && new RegExp(`\\b${escapeRegex(k)}\\b`, 'i').test(bodyText || ''));
  if (hit) {
    conversation.mode = 'human';
    conversation.handoffReason = `Customer mentioned "${hit}"`;
    await conversation.save();
    await addSystemNote(conversation, `Handed to a human: customer mentioned "${hit}".`);
  }

  if (conversation.mode === 'ai' && business.agent?.enabled !== false) {
    scheduleAgentReply(conversation._id);
  }
  publishEvent(business._id, { type: 'conversation', id: String(conversation._id) });

  return { message, conversation, customer, duplicate: false };
}

const NATIVE_APP = { instagram: 'the Instagram app', messenger: 'Facebook or Messenger', tiktok: 'the TikTok app' };

/** A message the business sent from the native app (Instagram / Messenger echo). Treat as a human reply and pause the AI. */
export async function handleEcho({ business, channel, externalUserId, text, externalId, timestamp }) {
  if (externalId && (await Message.exists({ business: business._id, externalId }))) return null; // our own send
  const customer = await Customer.findOne({ business: business._id, [`identities.${channel}`]: externalUserId });
  if (!customer) return null;
  const conversation = await Conversation.findOne({ business: business._id, customer: customer._id, channel });
  if (!conversation) return null;
  try {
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
  } catch (err) {
    if (externalId && isDuplicateKeyError(err)) return null; // already stored (our own send or a retried echo)
    throw err;
  }
  conversation.lastMessageAt = timestamp || new Date();
  conversation.lastMessagePreview = (text || '').slice(0, 140);
  if (conversation.mode === 'ai') {
    conversation.mode = 'human';
    conversation.handoffReason = `A team member replied from ${NATIVE_APP[channel] || 'the app'}`;
  }
  await conversation.save();
  publishEvent(business._id, { type: 'conversation', id: String(conversation._id) });
  return conversation;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
