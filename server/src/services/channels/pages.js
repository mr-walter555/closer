import { config } from '../../config.js';
import { graphRequest } from './graph.js';

/**
 * Messenger Platform helpers shared by Facebook Messenger and Instagram (when the Instagram
 * account is connected through its Facebook Page). Both send with the Page token.
 */
const base = () => `https://graph.facebook.com/${config.meta.graphVersion}`;

/** Send a text. HUMAN_AGENT lets a person (not the bot) reply up to 7 days after the customer's last message. */
export async function sendPageMessage({ accessToken, recipientId, text, humanAgentTag = false }) {
  const body = {
    recipient: { id: recipientId },
    message: { text },
    messaging_type: humanAgentTag ? 'MESSAGE_TAG' : 'RESPONSE',
    ...(humanAgentTag ? { tag: 'HUMAN_AGENT' } : {}),
  };
  const data = await graphRequest(`${base()}/me/messages`, { method: 'POST', token: accessToken, body });
  return { externalId: data?.message_id };
}

/** Send an image by public URL (Messenger Platform attachment). */
export async function sendPageImage({ accessToken, recipientId, imageUrl, humanAgentTag = false }) {
  const body = {
    recipient: { id: recipientId },
    message: { attachment: { type: 'image', payload: { url: imageUrl, is_reusable: true } } },
    messaging_type: humanAgentTag ? 'MESSAGE_TAG' : 'RESPONSE',
    ...(humanAgentTag ? { tag: 'HUMAN_AGENT' } : {}),
  };
  const data = await graphRequest(`${base()}/me/messages`, { method: 'POST', token: accessToken, body });
  return { externalId: data?.message_id };
}

/** Name of a Messenger customer (PSID). Best effort: empty when Meta won't share it. */
export async function getMessengerProfile({ accessToken, psid }) {
  try {
    const p = await graphRequest(`${base()}/${psid}?fields=first_name,last_name,name`, { token: accessToken });
    return { name: p.name || [p.first_name, p.last_name].filter(Boolean).join(' ') };
  } catch {
    return {};
  }
}

/**
 * Normalize `entry[].messaging[]` events (same shape for object "page" and "instagram").
 * accountId is entry.id: the Page id for Messenger, the Instagram account id for Instagram.
 */
export function parseMessagingEntries(body) {
  const messages = [];
  const echoes = [];
  for (const entry of body?.entry || []) {
    const accountId = entry.id;
    for (const ev of entry.messaging || []) {
      const msg = ev.message;
      const postback = ev.postback;
      if (!msg && !postback) continue; // delivery / read receipts etc.
      if (msg?.is_deleted) continue;
      const att = msg?.attachments?.[0];
      const attType = att?.type;
      const attachments = (msg?.attachments || []).map((a) => a.type).join(', ');
      const text = msg?.text || postback?.title || (attachments ? `[${attachments}]` : '[message]');
      const mediaType = ['image', 'video', 'audio', 'file'].includes(attType) ? attType : 'attachment';
      const item = {
        accountId,
        externalId: msg?.mid || postback?.mid,
        timestamp: new Date(Number(ev.timestamp) || Date.now()),
        type: msg?.text || postback ? 'text' : mediaType,
        text,
        mediaUrl: att?.payload?.url,
      };
      if (msg?.is_echo) echoes.push({ ...item, externalUserId: ev.recipient?.id });
      else messages.push({ ...item, externalUserId: ev.sender?.id });
    }
  }
  return { messages, echoes };
}

/** Facebook Messenger webhook (object: "page"). */
export function parseMessengerWebhook(body) {
  const { messages, echoes } = parseMessagingEntries(body);
  const withPage = ({ accountId, ...m }) => ({ ...m, pageId: accountId });
  return { messages: messages.map(withPage), echoes: echoes.map(withPage) };
}
