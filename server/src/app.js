import { randomUUID } from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { logger } from './logger.js';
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

  // One log line per request. Each request gets an id (the caller's X-Request-Id if sane, else a new
  // one), echoed back in the response, and every line logged through req.log carries it.
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && /^[\w.-]{1,128}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      // Lines logged through req.log carry a top-level reqId instead of repeating the whole request.
      quietReqLogger: true,
      autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      // Method, path and status only: no headers, and no query string (OAuth codes live there).
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, path: String(req.url).split('?')[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    })
  );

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

  // Liveness: the process is up (use for restarts). Readiness: it can serve traffic (use for load balancers).
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/ready', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ ok: connected, mongo: connected ? 'connected' : 'disconnected' });
  });
  app.use('/webhooks', rateLimit({ windowMs: 60_000, limit: 1200 }), webhooks);
  app.use('/oauth', rateLimit({ windowMs: 60_000, limit: 60 }), oauth);

  // The dashboard authenticates with a Bearer token, not cookies, so cross-site credentials stay off.
  app.use('/api', cors({ origin: config.clientOrigins }));
  if (config.enableSimulator) app.use('/api/dev', clerk, dev);
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600 }), clerk, api);

  app.use(errorHandler);
  return app;
}
