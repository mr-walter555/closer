import { config } from '../config.js';
import { holdLock } from './locks.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('agent');

/**
 * Per-conversation queue for AI replies.
 * - Debounces bursts ("hi" / "I want the red one" / "how much") into one reply.
 * - Never runs two replies for the same conversation at the same time.
 *
 * Default driver is in-memory (fine for one server process). Set REDIS_URL and call
 * initAgentQueue() to use BullMQ + Redis so several instances can share the work.
 */
const timers = new Map();
const running = new Map();
let runner = null;

let mode = 'memory';
let queue = null;
let worker = null;
let lockConnection = null;
let workerId = null;

export const debounceMs = () => Number(process.env.AGENT_DEBOUNCE_MS ?? 2000);
export const agentQueueMode = () => mode;

export function setAgentRunner(fn) {
  runner = fn;
}

/** Switch to the Redis/BullMQ driver when a Redis URL is configured. Safe to call once at boot. */
export async function initAgentQueue({ url } = {}) {
  const redisUrl = url || config.redisUrl;
  if (!redisUrl) return mode;
  if (mode === 'redis') return mode;

  const [{ Queue, Worker }, { default: Redis }] = await Promise.all([import('bullmq'), import('ioredis')]);
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const workerConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  lockConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  queue = new Queue('closer-agent-replies', { connection });
  workerId = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

  worker = new Worker(
    'closer-agent-replies',
    async (job) => {
      const id = String(job.data.conversationId);
      const stamp = job.data.stamp;

      // A newer message arrived for this conversation, so this delayed job is stale.
      const current = await lockConnection.get(`closer:agent-stamp:${id}`);
      if (current && stamp && current !== stamp) return;

      // One reply per conversation at a time across all instances. The lock is renewed while the
      // reply is being written, so a slow reply can't outlive it and let a second one start.
      const { acquired } = await holdLock(`closer:agent-lock:${id}`, () => runner?.(id), {
        redis: lockConnection,
        token: workerId,
      });
      if (!acquired) {
        // Another worker is replying for this conversation; try again shortly.
        await queue.add(
          'reply',
          { conversationId: id, stamp },
          { delay: debounceMs(), removeOnComplete: true, removeOnFail: 50 }
        );
      }
    },
    { connection: workerConnection, concurrency: 5 }
  );
  worker.on('failed', (job, err) => log.error({ err, jobId: job?.id }, 'reply job failed'));
  mode = 'redis';
  return mode;
}

export async function closeAgentQueue() {
  await worker?.close();
  await queue?.close();
  await lockConnection?.quit().catch(() => {});
  worker = null;
  queue = null;
  lockConnection = null;
  mode = 'memory';
}

export function scheduleAgentReply(conversationId) {
  const id = String(conversationId);

  if (mode === 'redis' && queue && lockConnection) {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    lockConnection
      .set(`closer:agent-stamp:${id}`, stamp, 'EX', 300)
      .then(() =>
        queue.add(
          'reply',
          { conversationId: id, stamp },
          { delay: debounceMs(), jobId: `agent-${id}-${stamp}`, removeOnComplete: true, removeOnFail: 50 }
        )
      )
      .catch((err) => log.error({ err, conversationId: id }, 'could not queue the AI reply'));
    return;
  }

  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      const prev = running.get(id) || Promise.resolve();
      const next = prev
        .catch(() => {})
        .then(() => runner?.(id))
        .catch((err) => log.error({ err, conversationId: id }, 'AI reply failed'))
        .finally(() => {
          if (running.get(id) === next) running.delete(id);
        });
      running.set(id, next);
    }, debounceMs())
  );
}

/**
 * Shutdown (memory driver): cancel replies that haven't started yet and wait for the ones already
 * running. A cancelled reply's message is saved; the AI answers on the customer's next message.
 */
export async function waitForAgentReplies() {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  await Promise.allSettled([...running.values()]);
}

/** For tests: wait until nothing is pending (memory driver). */
export async function drainAgentQueue() {
  for (let i = 0; i < 50 && (timers.size || running.size); i++) {
    await new Promise((r) => setTimeout(r, Math.max(debounceMs(), 10) + 5));
    await Promise.allSettled([...running.values()]);
  }
}
