import { WebhookEvent } from '../models/index.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('webhooks');

/**
 * Durable webhook inbox. Routes save each verified webhook (recordWebhook) before answering 200,
 * then process it straight away (processWebhookEvent). If the process dies first, or a handler
 * fails, retryPendingWebhooks (cron, every minute) picks the event up again. Re-processing is safe:
 * messages dedupe on their platform id and markOrderPaid settles an order once.
 *
 * Handlers register themselves from routes/webhooks.js, keeping this module free of route imports.
 */
export const MAX_WEBHOOK_ATTEMPTS = 5;
const DAY = 86_400_000;
const handlers = new Map();

export function registerWebhookHandler(source, fn) {
  handlers.set(source, fn);
}

/** Save a verified webhook. Throws if the database is unavailable, so the route answers 500 and the platform retries. */
export async function recordWebhook(source, body) {
  const event = await WebhookEvent.create({ source, body: body ?? {} });
  return event._id;
}

/** Claim one pending event (only one worker can) and run its handler. Returns 'done' | 'pending' | 'failed' | null. */
export async function processWebhookEvent(id) {
  const event = await WebhookEvent.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'processing', claimedAt: new Date() }, $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  return event ? runClaimed(event) : null;
}

async function runClaimed(event) {
  if (event.attempts > MAX_WEBHOOK_ATTEMPTS) {
    // Claimed this many times without finishing: the process kept dying mid-way. Stop retrying.
    await finish(event, 'failed', 'Processing never finished (the server stopped while handling it)');
    return 'failed';
  }
  const handler = handlers.get(event.source);
  try {
    if (!handler) throw new Error(`No handler registered for ${event.source} webhooks`);
    await handler(event.body);
    await finish(event, 'done');
    return 'done';
  } catch (err) {
    const message = String(err?.message || err).slice(0, 500);
    const giveUp = event.attempts >= MAX_WEBHOOK_ATTEMPTS;
    if (giveUp) await finish(event, 'failed', message);
    else await WebhookEvent.updateOne({ _id: event._id }, { $set: { status: 'pending', lastError: message } });
    log.error(
      { err, source: event.source, eventId: String(event._id), attempt: event.attempts, giveUp },
      giveUp ? 'webhook failed for good' : 'webhook failed, will retry'
    );
    return giveUp ? 'failed' : 'pending';
  }
}

function finish(event, status, lastError) {
  const keepDays = status === 'done' ? 7 : 30;
  return WebhookEvent.updateOne(
    { _id: event._id },
    {
      $set: {
        status,
        processedAt: new Date(),
        expireAt: new Date(Date.now() + keepDays * DAY),
        ...(lastError ? { lastError } : {}),
      },
      ...(lastError ? {} : { $unset: { lastError: 1 } }),
    }
  );
}

/**
 * Retry events left behind: pending for over pendingAfterMs (a handler failed, or we never got to
 * them), or processing for over stuckAfterMs (the server died while handling them).
 */
export async function retryPendingWebhooks({
  now = Date.now(),
  pendingAfterMs = 60_000,
  stuckAfterMs = 5 * 60_000,
  limit = 100,
} = {}) {
  const candidates = await WebhookEvent.find({
    $or: [
      { status: 'pending', updatedAt: { $lte: new Date(now - pendingAfterMs) } },
      { status: 'processing', claimedAt: { $lte: new Date(now - stuckAfterMs) } },
    ],
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .select('_id status claimedAt');

  const summary = { retried: 0, done: 0, failed: 0 };
  for (const c of candidates) {
    // Claim atomically; a stuck claim is taken over only if nobody re-claimed it since we looked.
    const filter =
      c.status === 'pending'
        ? { _id: c._id, status: 'pending' }
        : { _id: c._id, status: 'processing', claimedAt: c.claimedAt };
    const event = await WebhookEvent.findOneAndUpdate(
      filter,
      { $set: { status: 'processing', claimedAt: new Date() }, $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );
    if (!event) continue;
    summary.retried++;
    const outcome = await runClaimed(event);
    if (outcome === 'done') summary.done++;
    else if (outcome === 'failed') summary.failed++;
  }
  return summary;
}
