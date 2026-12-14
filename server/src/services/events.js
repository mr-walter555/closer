import { config } from '../config.js';

/**
 * Pub/sub for live dashboard updates (SSE at /api/events).
 * Events are scoped to a business: { type: 'conversation' | 'order' | 'business' | 'customer' | 'product', id? }.
 *
 * Default driver is in-process (one server instance). Set REDIS_URL and call initEventsBridge()
 * to fan events out across several instances with Redis pub/sub.
 */
const subscribers = new Map();
const CHANNEL = 'closer:events';

let publisher = null;
let subscriber = null;

const keyOf = (businessId) => String(businessId);

export function subscribeEvents(businessId, listener) {
  const key = keyOf(businessId);
  let set = subscribers.get(key);
  if (!set) {
    set = new Set();
    subscribers.set(key, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (!set.size) subscribers.delete(key);
  };
}

/** JSON envelope sent over Redis: keeps business scoping explicit. */
export function encodeBridgeMessage(businessId, event) {
  return JSON.stringify({ businessId: keyOf(businessId), event });
}

export function decodeBridgeMessage(message) {
  try {
    const parsed = JSON.parse(message);
    if (!parsed?.businessId || !parsed?.event?.type) return null;
    return { businessId: keyOf(parsed.businessId), event: parsed.event };
  } catch {
    return null;
  }
}

function dispatchLocal(businessId, payload) {
  const set = subscribers.get(keyOf(businessId));
  if (!set?.size) return;
  for (const listener of [...set]) {
    try {
      listener(payload);
    } catch {
      /* a broken listener must never break the caller */
    }
  }
}

export function publishEvent(businessId, event) {
  if (!businessId || !event?.type) return;
  const payload = { ...event, at: new Date().toISOString() };
  if (publisher) {
    publisher.publish(CHANNEL, encodeBridgeMessage(businessId, payload)).catch(() => {});
    return;
  }
  dispatchLocal(businessId, payload);
}

/** Connect Redis pub/sub when REDIS_URL is set. Optional; returns the driver in use. */
export async function initEventsBridge({ url } = {}) {
  const redisUrl = url || config.redisUrl;
  if (!redisUrl || publisher) return publisher ? 'redis' : 'local';
  const { default: Redis } = await import('ioredis');
  publisher = new Redis(redisUrl, { maxRetriesPerRequest: null });
  subscriber = new Redis(redisUrl, { maxRetriesPerRequest: null });
  await subscriber.subscribe(CHANNEL);
  subscriber.on('message', (channel, message) => {
    if (channel !== CHANNEL) return;
    const decoded = decodeBridgeMessage(message);
    if (decoded) dispatchLocal(decoded.businessId, decoded.event);
  });
  return 'redis';
}

export async function closeEventsBridge() {
  await subscriber?.quit().catch(() => {});
  await publisher?.quit().catch(() => {});
  subscriber = null;
  publisher = null;
}

export function eventSubscriberCount(businessId) {
  return subscribers.get(keyOf(businessId))?.size || 0;
}
