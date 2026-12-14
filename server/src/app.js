import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { clerk } from './middleware/auth.js';
import { errorHandler } from './utils/http.js';
import { webhooks } from './routes/webhooks.js';
import { oauth } from './routes/oauth.js';
import { api } from './routes/api.js';
import { dev } from './routes/dev.js';
import './services/agent.js'; // registers the AI runner with the reply queue

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());

  // Keep the raw body: Meta and Paystack signatures are computed over the exact bytes.
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.use('/webhooks', rateLimit({ windowMs: 60_000, limit: 1200 }), webhooks);
  app.use('/oauth', rateLimit({ windowMs: 60_000, limit: 60 }), oauth);

  app.use('/api', cors({ origin: config.clientOrigin.split(','), credentials: true }));
  if (config.enableSimulator) app.use('/api/dev', clerk, dev);
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600 }), clerk, api);

  app.use(errorHandler);
  return app;
}
