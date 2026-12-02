import { config } from '../../config.js';
import { graphRequest } from './graph.js';

// Uses the "Instagram API with Instagram Login" (no Facebook Page needed).
const base = () => `https://graph.instagram.com/${config.meta.graphVersion}`;

/**
 * Send a DM. Inside 24h of the customer's last message: normal RESPONSE.
 * Between 24h and 7 days, only a human may reply, using the HUMAN_AGENT tag.
 */
export async function sendInstagramText({ accessToken, recipientId, text, humanAgentTag = false }) {
  const body = {
    recipient: { id: recipientId },
    message: { text },
    ...(humanAgentTag ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
  };
  const data = await graphRequest(`${base()}/me/messages`, { method: 'POST', token: accessToken, body });
  return { externalId: data?.message_id };
}

export async function getInstagramProfile({ accessToken, igsid }) {
  try {
    return await graphRequest(`${base()}/${igsid}?fields=name,username`, { token: accessToken });
  } catch {
    return {};
  }
}

/**
 * Parse an Instagram messaging webhook body.
 * Returns normalized inbound messages plus "echoes" (messages the business sent, e.g. from the IG app).
 */
export function parseInstagramWebhook(body) {
  const messages = [];
  const echoes = [];
  for (const entry of body?.entry || []) {
    const igUserId = entry.id;
    for (const ev of entry.messaging || []) {
      const msg = ev.message;
      if (!msg || msg.is_deleted) continue;
      const attachments = (msg.attachments || []).map((a) => a.type).join(', ');
      const text = msg.text || (attachments ? `[${attachments}]` : '[message]');
      const item = {
        igUserId,
        externalId: msg.mid,
        timestamp: new Date(Number(ev.timestamp) || Date.now()),
        type: msg.text ? 'text' : 'attachment',
        text,
        mediaUrl: msg.attachments?.[0]?.payload?.url,
      };
      if (msg.is_echo) echoes.push({ ...item, externalUserId: ev.recipient?.id });
      else messages.push({ ...item, externalUserId: ev.sender?.id });
    }
  }
  return { messages, echoes };
}
