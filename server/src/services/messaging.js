import { config } from '../config.js';
import { Business, Conversation, Customer, Message } from '../models/index.js';
import { HttpError } from '../utils/http.js';
import { sendWhatsAppText } from './channels/whatsapp.js';
import { sendInstagramText } from './channels/instagram.js';

const TOKEN_FIELDS = '+channels.whatsapp.accessToken +channels.instagram.accessToken';

export function loadBusinessWithTokens(id) {
  return Business.findById(id).select(TOKEN_FIELDS);
}

/** Which kind of send is allowed right now, per Meta's messaging-window rules. */
export function sendPolicy(conversation, sender) {
  if (conversation.windowOpen()) return { allowed: true, humanAgentTag: false };
  if (sender === 'agent' && conversation.humanAgentWindowOpen()) return { allowed: true, humanAgentTag: true };
  const why =
    conversation.channel === 'whatsapp'
      ? 'The 24-hour WhatsApp window has closed. Only an approved template message can be sent until the customer writes again.'
      : 'The Instagram messaging window has closed (24h for automated replies, 7 days for human replies).';
  return { allowed: false, reason: why };
}

/**
 * Send a text to the customer on the conversation's channel and record it.
 * sender: 'ai' | 'agent' | 'system'
 */
export async function sendOutbound({ conversationId, text, sender = 'ai', agentId, type = 'text', meta }) {
  if (!text?.trim()) throw new HttpError(400, 'Message text is required');
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw new HttpError(404, 'Conversation not found');
  const [business, customer] = await Promise.all([
    loadBusinessWithTokens(conversation.business),
    Customer.findById(conversation.customer),
  ]);

  const policy = sendPolicy(conversation, sender);
  if (!policy.allowed) throw new HttpError(409, policy.reason);

  const message = await Message.create({
    business: business._id,
    conversation: conversation._id,
    direction: 'outbound',
    sender,
    agentId,
    type,
    text,
    status: 'queued',
    meta,
  });

  try {
    const result = await deliver({ business, conversation, customer, text, humanAgentTag: policy.humanAgentTag });
    message.status = 'sent';
    message.externalId = result.externalId;
    if (result.simulated) message.meta = { ...(message.meta || {}), simulated: true };
  } catch (err) {
    message.status = 'failed';
    message.error = err.message;
  }
  await message.save();

  conversation.lastMessageAt = new Date();
  conversation.lastMessagePreview = text.slice(0, 140);
  await conversation.save();

  if (message.status === 'failed') throw new HttpError(502, `Could not deliver message: ${message.error}`);
  return message;
}

async function deliver({ business, conversation, customer, text, humanAgentTag }) {
  if (conversation.channel === 'whatsapp') {
    const wa = business.channels.whatsapp;
    if (!wa?.accessToken || !wa.phoneNumberId) return simulateOrFail('WhatsApp');
    return sendWhatsAppText({
      phoneNumberId: wa.phoneNumberId,
      accessToken: wa.accessToken,
      to: customer.identities.whatsapp,
      text: text.slice(0, 4096),
    });
  }
  if (conversation.channel === 'instagram') {
    const ig = business.channels.instagram;
    if (!ig?.accessToken) return simulateOrFail('Instagram');
    // Instagram caps a text DM at 1000 characters; split longer replies.
    const parts = chunk(text, 1000);
    let last;
    for (const part of parts) {
      last = await sendInstagramText({
        accessToken: ig.accessToken,
        recipientId: customer.identities.instagram,
        text: part,
        humanAgentTag,
      });
    }
    return last;
  }
  throw new Error(`Unsupported channel ${conversation.channel}`);
}

function simulateOrFail(channelName) {
  if (config.enableSimulator) return { externalId: undefined, simulated: true };
  throw new Error(`${channelName} is not connected for this business`);
}

function chunk(text, size) {
  if (text.length <= size) return [text];
  const out = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(' ', size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Record an internal note visible only in the dashboard. */
export function addSystemNote(conversation, text, meta) {
  return Message.create({
    business: conversation.business,
    conversation: conversation._id,
    direction: 'outbound',
    sender: 'system',
    type: 'note',
    text,
    status: 'sent',
    meta,
  });
}
