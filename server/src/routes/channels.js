import { Router } from 'express';
import { HttpError } from '../utils/http.js';
import { serializeBusiness } from '../services/businessView.js';
import { listWhatsAppTemplates } from '../services/channels/whatsapp.js';
import { SANDBOX_TEMPLATES } from '../services/channels/providers.js';
import {
  connectPages,
  connectWhatsApp,
  connectWhatsAppManual,
  disconnectPageChannel,
  disconnectWhatsApp,
  finishWhatsAppSetup,
  listPages,
  loadWithSecrets,
  metaClientConfig,
  recheckInstagram,
  refreshWhatsApp,
  selectPage,
  sendWhatsAppTest,
  whatsappPin,
} from '../services/channels/connect.js';
import { disconnectTikTok, tiktokAuthorizeUrl, tiktokClientConfig } from '../services/channels/tiktok.js';

/**
 * Connecting channels (mounted at /api/channels, after loadBusiness). Changing a connection is
 * owner-only; the Meta app ids are readable by any team member.
 */
export const channels = Router();

const ownerOnly = (req, _res, next) => next(req.business.ownerId === req.userId ? undefined : new HttpError(403, 'Only the owner can connect channels'));
const view = (b) => serializeBusiness(b);

// App id, Graph version and Login configuration ids the browser needs to open Meta's popups.
channels.get('/meta-config', (_req, res) => res.json(metaClientConfig()));

/* WhatsApp */
channels.post('/whatsapp/connect', ownerOnly, async (req, res) => {
  const { code, wabaId, phoneNumberId, businessId } = req.body || {};
  res.json(view(await connectWhatsApp(req.business._id, { code, wabaId, phoneNumberId, metaBusinessId: businessId })));
});
channels.post('/whatsapp/manual', ownerOnly, async (req, res) => {
  const { phoneNumberId, businessAccountId, displayPhone, accessToken } = req.body || {};
  res.json(view(await connectWhatsAppManual(req.business._id, { phoneNumberId, businessAccountId, displayPhone, accessToken })));
});
channels.post('/whatsapp/retry', ownerOnly, async (req, res) => {
  const pin = req.body?.pin ? String(req.body.pin).replace(/\D/g, '') : undefined;
  if (pin !== undefined && pin.length !== 6) throw new HttpError(400, 'The PIN has 6 digits.');
  res.json(view(await finishWhatsAppSetup(await loadWithSecrets(req.business._id), { pin })));
});
channels.post('/whatsapp/refresh', async (req, res) => {
  res.json(view(await refreshWhatsApp(req.business._id)));
});
channels.post('/whatsapp/test', ownerOnly, async (req, res) => {
  res.json(await sendWhatsAppTest(req.business._id, req.body?.to));
});
channels.get('/whatsapp/templates', async (req, res) => {
  const b = await loadWithSecrets(req.business._id);
  const wa = b.channels?.whatsapp;
  if (wa?.provider === 'sandbox') return res.json({ templates: SANDBOX_TEMPLATES });
  if (!wa?.accessToken || !wa?.businessAccountId) throw new HttpError(400, 'Connect WhatsApp first to load message templates');
  try {
    res.json({ templates: await listWhatsAppTemplates({ businessAccountId: wa.businessAccountId, accessToken: wa.accessToken }) });
  } catch (err) {
    throw new HttpError(502, `Could not load WhatsApp templates: ${err.userMessage || err.message}`);
  }
});
channels.get('/whatsapp/pin', ownerOnly, async (req, res) => {
  res.json({ pin: await whatsappPin(req.business._id) });
});
channels.post('/instagram/check', ownerOnly, async (req, res) => {
  res.json(view(await recheckInstagram(req.business._id)));
});
channels.post('/whatsapp/disconnect', ownerOnly, async (req, res) => {
  res.json(view(await disconnectWhatsApp(req.business._id)));
});

/* Messenger + Instagram (one Facebook Login) */
channels.post('/meta/connect', ownerOnly, async (req, res) => {
  res.json({ pages: await connectPages(req.business._id, { code: req.body?.code }) });
});
channels.get('/meta/pages', ownerOnly, async (req, res) => {
  res.json({ pages: await listPages(req.business._id) });
});
channels.post('/meta/select', ownerOnly, async (req, res) => {
  const { pageId, messenger, instagram } = req.body || {};
  res.json(view(await selectPage(req.business._id, { pageId, messenger: messenger !== false, instagram: instagram !== false })));
});
/* TikTok: the browser goes to TikTok's login page and comes back through /oauth/tiktok/callback. */
channels.get('/tiktok/config', (_req, res) => res.json(tiktokClientConfig()));
channels.post('/tiktok/start', ownerOnly, (req, res) => {
  res.json({ url: tiktokAuthorizeUrl({ businessId: req.business._id, userId: req.userId }) });
});
channels.post('/tiktok/disconnect', ownerOnly, async (req, res) => {
  res.json(view(await disconnectTikTok(req.business._id)));
});

// (Express 5 route paths don't take regex params, so one route per channel.)
for (const channel of ['messenger', 'instagram']) {
  channels.post(`/${channel}/disconnect`, ownerOnly, async (req, res) => {
    res.json(view(await disconnectPageChannel(req.business._id, channel)));
  });
}
