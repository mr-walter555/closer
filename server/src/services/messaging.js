import { Business, Conversation, Customer, Message } from '../models/index.js';
import { HttpError } from '../utils/http.js';
import { TIKTOK_SECRET_SELECT } from './channels/tiktok.js';
import { getChannelProvider } from './channels/providers.js';
import { publishEvent } from './events.js';

const TOKEN_FIELDS = `+channels.whatsapp.accessToken +channels.instagram.accessToken +channels.messenger.accessToken ${TIKTOK_SECRET_SELECT}`;
const WINDOW_CLOSED = {
  whatsapp: 'The 24-hour WhatsApp window has closed. Only an approved template message can be sent until the customer writes again.',
  instagram: 'The Instagram messaging window has closed (24h for automated replies, 7 days for human replies).',
  messenger: 'The Messenger messaging window has closed (24h for automated replies, 7 days for human replies).',
  tiktok: 'The 48-hour TikTok window has closed. You can reply again once the customer writes.',
};

export function loadBusinessWithTokens(id) {
  return Business.findById(id).select(TOKEN_FIELDS);
}

/** Which kind of send is allowed right now, per Meta's messaging-window rules. */
export function sendPolicy(conversation, sender) {
  if (conversation.windowOpen()) return { allowed: true, humanAgentTag: false };
  if (sender === 'agent' && conversation.humanAgentWindowOpen()) return { allowed: true, humanAgentTag: true };
  return { allowed: false, reason: WINDOW_CLOSED[conversation.channel] || 'The messaging window has closed.' };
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
    const provider = getChannelProvider(business, conversation.channel);
    const result =
      type === 'image'
        ? await provider.sendImage({ business, customer, conversation, imageUrl: meta?.imageUrl, caption: text, humanAgentTag: policy.humanAgentTag })
        : await provider.sendText({ business, customer, conversation, text, humanAgentTag: policy.humanAgentTag });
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
  publishEvent(conversation.business, { type: 'conversation', id: String(conversation._id) });

  if (message.status === 'failed') throw new HttpError(502, `Could not deliver message: ${message.error}`);
  return message;
}

/** Meta requires body parameters as text components, and a header image (if used) as its own component. */
export function templateComponents({ bodyParams = [], headerImageUrl } = {}) {
  const components = [];
  if (headerImageUrl) components.push({ type: 'header', parameters: [{ type: 'image', image: { link: headerImageUrl } }] });
  const params = (Array.isArray(bodyParams) ? bodyParams : []).map((p) => String(p ?? '').trim()).filter(Boolean);
  if (params.length) components.push({ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) });
  return components;
}

/**
 * Send an approved WhatsApp template message. Templates can be sent outside the 24-hour window
 * (e.g. to follow up after the window closed), so they bypass sendPolicy; only WhatsApp supports them.
 */
export async function sendTemplate({ conversationId, name, language = 'en_US', bodyParams = [], headerImageUrl, sender = 'agent', agentId, body }) {
  if (!name?.trim()) throw new HttpError(400, 'Template name is required');
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw new HttpError(404, 'Conversation not found');
  if (conversation.channel !== 'whatsapp') throw new HttpError(400, 'Templates are only available for WhatsApp conversations');
  const [business, customer] = await Promise.all([
    loadBusinessWithTokens(conversation.business),
    Customer.findById(conversation.customer),
  ]);
  const provider = getChannelProvider(business, conversation.channel);
  const wa = business.channels.whatsapp;
  if (provider.name !== 'sandbox') {
    if (!wa?.accessToken || !wa.phoneNumberId) throw new HttpError(400, 'WhatsApp is not connected for this business');
    if (!customer?.identities?.whatsapp) throw new HttpError(400, 'This customer has no WhatsApp number');
  }

  const params = (Array.isArray(bodyParams) ? bodyParams : []).map(String);
  const components = templateComponents({ bodyParams: params, headerImageUrl });
  const recordText = body?.trim() ? String(body).slice(0, 1024) : `[template: ${name}] ${params.filter(Boolean).join(' · ')}`.trim();
  const meta = { template: { name, language, bodyParams: params } };
  const message = await Message.create({
    business: business._id,
    conversation: conversation._id,
    direction: 'outbound',
    sender,
    agentId,
    type: 'template',
    text: recordText,
    status: 'queued',
    meta,
  });

  try {
    const result = await provider.sendTemplate({ business, customer, conversation, name, language, components });
    message.status = 'sent';
    message.externalId = result.externalId;
    if (result.simulated) message.meta = { ...(message.meta || {}), simulated: true };
  } catch (err) {
    message.status = 'failed';
    message.error = err.message;
  }
  await message.save();

  conversation.lastMessageAt = new Date();
  conversation.lastMessagePreview = recordText.slice(0, 140);
  await conversation.save();
  publishEvent(business._id, { type: 'conversation', id: String(conversation._id) });

  if (message.status === 'failed') throw new HttpError(502, `Could not send template: ${message.error}`);
  return message;
}

/** Record an internal note visible only in the dashboard. */
export async function addSystemNote(conversation, text, meta) {
  const note = await Message.create({
    business: conversation.business,
    conversation: conversation._id,
    direction: 'outbound',
    sender: 'system',
    type: 'note',
    text,
    status: 'sent',
    meta,
  });
  publishEvent(conversation.business, { type: 'conversation', id: String(conversation._id) });
  return note;
}
