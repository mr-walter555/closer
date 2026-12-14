import crypto from 'node:crypto';
import { config } from '../../config.js';
import { sendWhatsAppImage, sendWhatsAppTemplate, sendWhatsAppText } from './whatsapp.js';
import { sendInstagramImage, sendInstagramText } from './instagram.js';
import { sendPageImage, sendPageMessage } from './pages.js';
import { sendTikTokText, tiktokAccessToken } from './tiktok.js';

/**
 * ChannelProvider interface — one implementation per delivery mode:
 *
 *   sendText({ business, customer, conversation, text, humanAgentTag })   -> { externalId, simulated? }
 *   sendImage({ business, customer, conversation, imageUrl, caption, humanAgentTag }) -> { externalId, simulated? }
 *   sendTemplate({ business, customer, conversation, name, language, components })   -> { externalId, simulated? }
 *
 * "live" talks to Meta/TikTok. "sandbox" records the message locally and never contacts an
 * external service, so a business can prototype without real tokens or app review. Selected per
 * business/channel via channels.<name>.provider (Settings → Channels → Prototype mode).
 */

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

async function liveSend({ business, conversation, customer, text, imageUrl, humanAgentTag }) {
  if (conversation.channel === 'whatsapp') {
    const wa = business.channels.whatsapp;
    if (!wa?.accessToken || !wa.phoneNumberId) return simulateOrFail('WhatsApp');
    if (imageUrl) {
      return sendWhatsAppImage({
        phoneNumberId: wa.phoneNumberId,
        accessToken: wa.accessToken,
        to: customer.identities.whatsapp,
        imageUrl,
        caption: text,
      });
    }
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
    if (imageUrl) {
      return sendInstagramImage({
        accessToken: ig.accessToken,
        recipientId: customer.identities.instagram,
        imageUrl,
        humanAgentTag,
        connectedVia: ig.connectedVia,
      });
    }
    let last;
    for (const part of chunk(text, 1000)) {
      last = await sendInstagramText({
        accessToken: ig.accessToken,
        recipientId: customer.identities.instagram,
        text: part,
        humanAgentTag,
        connectedVia: ig.connectedVia,
      });
    }
    return last;
  }
  if (conversation.channel === 'messenger') {
    const fb = business.channels.messenger;
    if (!fb?.accessToken) return simulateOrFail('Facebook Messenger');
    if (imageUrl) {
      return sendPageImage({ accessToken: fb.accessToken, recipientId: customer.identities.messenger, imageUrl, humanAgentTag });
    }
    let last;
    for (const part of chunk(text, 2000)) {
      last = await sendPageMessage({ accessToken: fb.accessToken, recipientId: customer.identities.messenger, text: part, humanAgentTag });
    }
    return last;
  }
  if (conversation.channel === 'tiktok') {
    if (imageUrl) throw new Error('TikTok does not support sending images yet');
    const tt = business.channels.tiktok;
    if (!tt?.accessToken || !tt.businessId) return simulateOrFail('TikTok');
    if (!conversation.externalThreadId) throw new Error('No TikTok conversation to reply to yet');
    const accessToken = await tiktokAccessToken(business);
    let last;
    for (const part of chunk(text, 1000)) {
      last = await sendTikTokText({ accessToken, businessId: tt.businessId, conversationId: conversation.externalThreadId, text: part });
    }
    return last;
  }
  throw new Error(`Unsupported channel ${conversation.channel}`);
}

const liveProvider = {
  name: 'live',
  sendText: ({ imageUrl, ...args }) => liveSend({ ...args }),
  sendImage: (args) => {
    if (!args.imageUrl) throw new Error('Image URL is missing');
    return liveSend({ ...args });
  },
  sendTemplate: async ({ business, customer, conversation, name, language, components }) => {
    if (conversation.channel !== 'whatsapp') throw new Error('Templates are only available for WhatsApp conversations');
    const wa = business.channels.whatsapp;
    if (!wa?.accessToken || !wa.phoneNumberId) return simulateOrFail('WhatsApp');
    return sendWhatsAppTemplate({
      phoneNumberId: wa.phoneNumberId,
      accessToken: wa.accessToken,
      to: customer.identities.whatsapp,
      name,
      language,
      components,
    });
  },
};

const sandboxResult = (conversation, kind) => ({
  externalId: `sandbox:${conversation.channel}:${kind}:${crypto.randomUUID()}`,
  simulated: true,
});

const sandboxProvider = {
  name: 'sandbox',
  sendText: async ({ conversation }) => sandboxResult(conversation, 'text'),
  sendImage: async ({ conversation }) => sandboxResult(conversation, 'image'),
  sendTemplate: async ({ conversation }) => sandboxResult(conversation, 'template'),
};

/** Sample approved templates returned in sandbox mode so template flows work without Meta. */
export const SANDBOX_TEMPLATES = [
  { name: 'payment_reminder', language: 'en_US', category: 'UTILITY', body: 'Hi {{1}}, just a reminder that your order {{2}} is awaiting payment. Reply here if you need help.', variables: 2 },
  { name: 'order_ready', language: 'en_US', category: 'UTILITY', body: 'Hi {{1}}, your order is ready! Let us know when you would like it delivered.', variables: 1 },
  { name: 'money_brief', language: 'en_US', category: 'UTILITY', body: 'Money Brief for {{1}} ({{2}}): {{3}}', variables: 3 },
  { name: 'birthday_greeting', language: 'en_US', category: 'UTILITY', body: 'Happy birthday, {{1}}! Wishing you a wonderful day from all of us.', variables: 1 },
];

export const channelProviderName = (business, channel) =>
  business?.channels?.[channel]?.provider === 'sandbox' ? 'sandbox' : 'live';

export const isSandboxChannel = (business, channel) => channelProviderName(business, channel) === 'sandbox';

export function getChannelProvider(business, channel) {
  return channelProviderName(business, channel) === 'sandbox' ? sandboxProvider : liveProvider;
}
