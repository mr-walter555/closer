import crypto from 'node:crypto';
import { config } from '../config.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('locks');

/**
 * Redis locks for running several server instances. Without Redis (one instance) every helper
 * simply runs the work, so single-server setups behave exactly as before.
 *
 * - runOncePerSlot: a scheduled job runs on one instance per tick, not on every instance.
 * - holdLock: a lock that is renewed while the work runs, so long work can't outlive its lock.
 */
let client = null;
let ownsClient = false;

const RELEASE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
const RENEW =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end";

/** Connect when REDIS_URL is set. Returns true when locks are Redis-backed. */
export async function initLocks({ url } = {}) {
  const redisUrl = url || config.redisUrl;
  if (client) return true;
  if (!redisUrl) return false;
  const { default: Redis } = await import('ioredis');
  client = new Redis(redisUrl, { maxRetriesPerRequest: null });
  ownsClient = true;
  return true;
}

/** Tests: use a fake Redis client (or null for no Redis). */
export function setLockClient(fake) {
  client = fake;
  ownsClient = false;
}

export async function closeLocks() {
  if (ownsClient) await client?.quit().catch(() => {});
  client = null;
  ownsClient = false;
}

/**
 * Run a scheduled job on only one instance per time slot (default: the minute it fired in).
 * The slot key is left to expire rather than released, so an instance whose clock fires a little
 * late can't run the same tick again. If Redis can't be reached the run is skipped (never doubled).
 */
export async function runOncePerSlot(name, fn, { now = Date.now(), slotMs = 60_000, ttlMs = 10 * 60_000 } = {}) {
  if (!client) return fn();
  const key = `closer:cron:${name}:${Math.floor(now / slotMs)}`;
  let claimed;
  try {
    claimed = await client.set(key, String(process.pid), 'PX', ttlMs, 'NX');
  } catch (err) {
    log.error({ err, job: name }, 'Redis unavailable, skipping this run');
    return { skipped: true };
  }
  if (!claimed) return { skipped: true };
  return fn();
}

/**
 * Hold `key` while fn runs, renewing it every renewEveryMs so it never expires mid-work. If this
 * process dies, renewal stops and the lock lapses after ttlMs. Released only by its own owner.
 * Returns { acquired: false } when someone else holds it, else { acquired: true, result }.
 */
export async function holdLock(
  key,
  fn,
  { redis = client, ttlMs = 120_000, renewEveryMs = 40_000, token = crypto.randomUUID() } = {}
) {
  if (!redis) return { acquired: true, result: await fn() };
  const got = await redis.set(key, token, 'PX', ttlMs, 'NX');
  if (!got) return { acquired: false };
  const renew = setInterval(() => {
    redis.eval(RENEW, 1, key, token, ttlMs).catch((err) => log.warn({ err, key }, 'lock renewal failed'));
  }, renewEveryMs);
  try {
    return { acquired: true, result: await fn() };
  } finally {
    clearInterval(renew);
    await redis.eval(RELEASE, 1, key, token).catch(() => {});
  }
}
