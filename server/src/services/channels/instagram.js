import { config } from '../../config.js';
import { graphRequest } from './graph.js';
import { parseMessagingEntries, sendPageImage, sendPageMessage } from './pages.js';

/**
 * Instagram DMs. Two ways in:
 *  - connectedVia 'facebook' (current): the account is linked to a Facebook Page and we use the
 *    Page token on graph.facebook.com, through the Messenger Platform.
 *  - connectedVia 'instagram_login' (legacy): an Instagram-login token on graph.instagram.com.
 */
const igBase = () => `https://graph.instagram.com/${config.meta.graphVersion}`;
const fbBase = () => `https://graph.facebook.com/${config.meta.graphVersion}`;

/**
 * Send a DM. Inside 24h of the customer's last message: normal RESPONSE.
 * Between 24h and 7 days, only a human may reply, using the HUMAN_AGENT tag.
 */
export async function sendInstagramText({
  accessToken,
  recipientId,
  text,
  humanAgentTag = false,
  connectedVia = 'facebook',
}) {
  if (connectedVia === 'facebook') return sendPageMessage({ accessToken, recipientId, text, humanAgentTag });
  const body = {
    recipient: { id: recipientId },
    message: { text },
    ...(humanAgentTag ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
  };
  const data = await graphRequest(`${igBase()}/me/messages`, { method: 'POST', token: accessToken, body });
  return { externalId: data?.message_id };
}

/** Send an image DM by public URL. */
export async function sendInstagramImage({
  accessToken,
  recipientId,
  imageUrl,
  humanAgentTag = false,
  connectedVia = 'facebook',
}) {
  if (connectedVia === 'facebook') return sendPageImage({ accessToken, recipientId, imageUrl, humanAgentTag });
  const body = {
    recipient: { id: recipientId },
    message: { attachment: { type: 'image', payload: { url: imageUrl } } },
    ...(humanAgentTag ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
  };
  const data = await graphRequest(`${igBase()}/me/messages`, { method: 'POST', token: accessToken, body });
  return { externalId: data?.message_id };
}

export async function getInstagramProfile({ accessToken, igsid, connectedVia = 'facebook' }) {
  const base = connectedVia === 'facebook' ? fbBase() : igBase();
  try {
    return await graphRequest(`${base}/${igsid}?fields=name,username`, { token: accessToken });
  } catch {
    return {};
  }
}

/**
 * Parse an Instagram messaging webhook body (object: "instagram"; entry.id is the business's
 * Instagram account id). Returns inbound messages plus "echoes" (messages the business sent,
 * e.g. from the Instagram app).
 */
export function parseInstagramWebhook(body) {
  const { messages, echoes } = parseMessagingEntries(body);
  const withIg = ({ accountId, ...m }) => ({ ...m, igUserId: accountId });
  return { messages: messages.map(withIg), echoes: echoes.map(withIg) };
}
