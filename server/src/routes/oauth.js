import { Router } from 'express';
import { config } from '../config.js';
import { connectTikTok } from '../services/channels/tiktok.js';

/**
 * OAuth redirects from other platforms. The browser arrives here straight from the platform, with no
 * Closer session, so each flow trusts only its signed `state`. Always ends by sending the browser back
 * to Settings → Channels with the outcome in the query string.
 */
export const oauth = Router();

const backToChannels = (params) =>
  `${config.clientOrigin.split(',')[0]}/settings/channels?${new URLSearchParams(params)}`;

oauth.get('/tiktok/callback', async (req, res) => {
  const { code, state, error, error_description: description } = req.query;
  if (error)
    return res.redirect(
      backToChannels({ tiktok: 'cancelled', ...(description ? { message: String(description) } : {}) })
    );
  try {
    await connectTikTok({ state, code });
    res.redirect(backToChannels({ tiktok: 'connected' }));
  } catch (err) {
    req.log.error({ err, module: 'oauth', channel: 'tiktok' }, 'TikTok connection failed');
    res.redirect(backToChannels({ tiktok: 'error', message: err.message }));
  }
});
