import { Router } from 'express';
import { subscribeEvents } from '../services/events.js';

/**
 * Server-Sent Events stream for the signed-in business. Mounted under /api (after loadBusiness),
 * so the business is already resolved from the X-Business-Id header the client sends.
 */
export const events = Router();

// Open streams, so shutdown can end them instead of waiting for browsers to disconnect.
const openStreams = new Set();

/** End every open live stream (graceful shutdown). Browsers reconnect to the next server. */
export function endLiveStreams() {
  for (const res of openStreams) res.end();
  openStreams.clear();
}

events.get('/', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  const write = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  write({ type: 'ready', businessId: String(req.business._id) });

  const unsubscribe = subscribeEvents(req.business._id, write);
  // Keeps proxies from closing an idle stream.
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
  openStreams.add(res);
  const cleanup = () => {
    clearInterval(heartbeat);
    unsubscribe();
    openStreams.delete(res);
  };
  req.on('close', cleanup);
  req.on('error', cleanup);
});
