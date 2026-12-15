import mongoose from 'mongoose';
import cron from 'node-cron';
import { config, productionConfigProblems } from './config.js';
import { createApp } from './app.js';
import { generateAllBriefs } from './services/brief.js';
import { runFollowUps } from './services/followups.js';
import { runBirthdayCampaigns } from './services/campaigns.js';
import { agentQueueMode, closeAgentQueue, initAgentQueue, waitForAgentReplies } from './services/agentQueue.js';
import { closeEventsBridge, initEventsBridge } from './services/events.js';
import { endLiveStreams } from './routes/events.js';
import { closeLocks, initLocks, runOncePerSlot } from './services/locks.js';
import { retryPendingWebhooks } from './services/webhookInbox.js';
import { createShutdown } from './shutdown.js';
import { logger, moduleLogger } from './logger.js';

const log = moduleLogger('server');
const jobLog = moduleLogger('jobs');

if (config.isProd) {
  const problems = productionConfigProblems();
  if (problems.length) {
    for (const p of problems) log.fatal({ module: 'config' }, p);
    log.fatal({ module: 'config' }, 'Refusing to start in production until these are fixed.');
    logger.flush();
    process.exit(1);
  }
}

await mongoose.connect(config.mongoUri);
log.info('MongoDB connected');

if (config.redisUrl) {
  const [queueDriver, eventsDriver] = await Promise.all([initAgentQueue(), initEventsBridge(), initLocks()]);
  log.info(
    { replyQueue: queueDriver, liveEvents: eventsDriver },
    'Redis connected; scheduled jobs run once across instances'
  );
}

const app = createApp();
const server = app.listen(config.port, () => {
  log.info({ port: config.port }, `Closer API on http://localhost:${config.port}`);
  if (config.enableSimulator) log.info('Simulator enabled: POST /api/dev/simulate');
  if (config.devMode && process.env.DEV_AUTH_USER_ID) {
    const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(config.publicUrl);
    if (local) {
      log.warn(
        { module: 'auth' },
        `DEV_MODE login bypass is ON: every request acts as ${process.env.DEV_AUTH_USER_ID}.`
      );
    } else {
      log.warn(
        { module: 'auth', publicUrl: config.publicUrl },
        'DEV_MODE login bypass is ON and PUBLIC_URL is not localhost. Anyone who can reach this server has full ' +
          'access without signing in. Use Clerk or turn DEV_MODE off.'
      );
    }
  }
});

// With Redis, each job runs on one instance per tick (runOncePerSlot); without Redis it just runs.
const cronTasks = [
  // Money Brief every morning (default 07:00 Lagos time) for yesterday, also sent to the owner's WhatsApp when configured.
  cron.schedule(
    config.briefCron,
    () =>
      runOncePerSlot('brief', () => generateAllBriefs({ sendWhatsApp: true })).catch((err) =>
        jobLog.error({ err, job: 'brief' }, 'scheduled job failed')
      ),
    { timezone: config.timezone }
  ),

  // Birthday greetings (default 09:00 Lagos time) for businesses that switched them on.
  cron.schedule(
    config.birthdayCron,
    () =>
      runOncePerSlot('birthdays', () => runBirthdayCampaigns())
        .then(
          (s) => s.sent && jobLog.info({ job: 'birthdays', sent: s.sent, failed: s.failed }, 'birthday greetings sent')
        )
        .catch((err) => jobLog.error({ err, job: 'birthdays' }, 'scheduled job failed')),
    { timezone: config.timezone }
  ),

  // Reminders for unpaid payment links (default every 15 minutes).
  cron.schedule(
    config.followUpCron,
    () =>
      runOncePerSlot('followups', () => runFollowUps())
        .then((s) => s.sent && jobLog.info({ job: 'followups', sent: s.sent, failed: s.failed }, 'follow-ups sent'))
        .catch((err) => jobLog.error({ err, job: 'followups' }, 'scheduled job failed')),
    { timezone: config.timezone }
  ),

  // Webhooks left behind by a crash, deploy or failed handler (every minute).
  cron.schedule('* * * * *', () =>
    runOncePerSlot('webhook-retry', () => retryPendingWebhooks())
      .then(logWebhookRetries)
      .catch((err) => jobLog.error({ err, job: 'webhook-retry' }, 'scheduled job failed'))
  ),
];

function logWebhookRetries(s) {
  if (s?.retried) {
    jobLog.info({ job: 'webhook-retry', retried: s.retried, done: s.done, failed: s.failed }, 'webhooks retried');
  }
}

// Pick up anything the previous process left unfinished. Claims are atomic, so several instances can do this at once.
retryPendingWebhooks()
  .then(logWebhookRetries)
  .catch((err) => jobLog.error({ err, job: 'webhook-retry' }, 'startup webhook retry failed'));

/* ---------- Graceful shutdown (deploys, restarts, Ctrl+C) ---------- */

const shutdown = createShutdown({
  steps: [
    { name: 'scheduled jobs', run: () => Promise.all(cronTasks.map((t) => t.stop())) },
    {
      name: 'HTTP server',
      run: async () => {
        // Stop accepting connections; in-flight requests finish, idle keep-alives and live streams close now.
        const closed = new Promise((resolve) => server.close(() => resolve()));
        server.closeIdleConnections?.();
        endLiveStreams();
        await closed;
      },
    },
    { name: 'AI replies', run: () => (agentQueueMode() === 'redis' ? closeAgentQueue() : waitForAgentReplies()) },
    { name: 'live events bridge', run: () => closeEventsBridge() },
    { name: 'locks', run: () => closeLocks() },
    { name: 'MongoDB', run: () => mongoose.disconnect() },
  ],
});

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Node would crash on these anyway; log them and close cleanly instead of dropping work mid-way.
process.on('unhandledRejection', (reason) => {
  log.fatal({ err: reason }, 'unhandled promise rejection');
  shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (err) => {
  log.fatal({ err }, 'uncaught exception');
  shutdown('uncaughtException', 1);
});
