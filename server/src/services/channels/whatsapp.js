import { config } from '../../config.js';
import { graphRequest } from './graph.js';

const base = () => `https://graph.facebook.com/${config.meta.graphVersion}`;

/** Send a free-form text message (only valid inside the 24-hour customer service window). */
export async function sendWhatsAppText({ phoneNumberId, accessToken, to, text }) {
  const data = await graphRequest(`${base()}/${phoneNumberId}/messages`, {
    method: 'POST',
    token: accessToken,
    body: {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { body: text, preview_url: true },
    },
  });
  return { externalId: data?.messages?.[0]?.id };
}

/** Send an approved template (needed to re-open a conversation after 24 hours). */
export async function sendWhatsAppTemplate({ phoneNumberId, accessToken, to, name, language = 'en', components = [] }) {
  const data = await graphRequest(`${base()}/${phoneNumberId}/messages`, {
    method: 'POST',
    token: accessToken,
    body: { messaging_product: 'whatsapp', to, type: 'template', template: { name, language: { code: language }, components } },
  });
  return { externalId: data?.messages?.[0]?.id };
}

export async function markWhatsAppRead({ phoneNumberId, accessToken, messageId }) {
  return graphRequest(`${base()}/${phoneNumberId}/messages`, {
    method: 'POST',
    token: accessToken,
    body: { messaging_product: 'whatsapp', status: 'read', message_id: messageId },
  }).catch(() => null);
}

/** Turn one inbound WhatsApp message object into our normalized shape. */
function normalizeMessage(msg, contactsById) {
  const base = {
    externalUserId: msg.from,
    name: contactsById[msg.from]?.profile?.name,
    externalId: msg.id,
    timestamp: new Date(Number(msg.timestamp) * 1000),
    type: msg.type,
  };
  switch (msg.type) {
    case 'text':
      return { ...base, text: msg.text?.body };
    case 'button':
      return { ...base, type: 'text', text: msg.button?.text };
    case 'interactive':
      return {
        ...base,
        type: 'text',
        text: msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '[interactive reply]',
      };
    case 'image':
    case 'video':
    case 'document':
    case 'audio':
    case 'sticker': {
      const media = msg[msg.type] || {};
      const caption = media.caption ? `: ${media.caption}` : '';
      return { ...base, text: `[${msg.type}${caption}]`, meta: { mediaId: media.id, mimeType: media.mime_type } };
    }
    case 'location':
      return { ...base, text: `[location: ${msg.location?.name || ''} ${msg.location?.latitude},${msg.location?.longitude}]` };
    default:
      return { ...base, text: `[${msg.type} message]` };
  }
}

/**
 * Parse a WhatsApp Cloud API webhook body.
 * Returns { messages: [{phoneNumberId, ...normalized}], statuses: [{externalId, status, error}] }.
 */
export function parseWhatsAppWebhook(body) {
  const messages = [];
  const statuses = [];
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== 'messages') continue;
      const value = change.value || {};
      const phoneNumberId = value.metadata?.phone_number_id;
      const contactsById = Object.fromEntries((value.contacts || []).map((c) => [c.wa_id, c]));
      for (const msg of value.messages || []) {
        messages.push({ phoneNumberId, ...normalizeMessage(msg, contactsById) });
      }
      for (const st of value.statuses || []) {
        statuses.push({ externalId: st.id, status: st.status, error: st.errors?.[0]?.title });
      }
    }
  }
  return { messages, statuses };
}
