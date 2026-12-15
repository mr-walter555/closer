import mongoose from 'mongoose';
import cron from 'node-cron';
import { config } from './config.js';
import { createApp } from './app.js';
import { generateAllBriefs } from './services/brief.js';
import { runFollowUps } from './services/followups.js';
import { runBirthdayCampaigns } from './services/campaigns.js';
import { initAgentQueue } from './services/agentQueue.js';
import { initEventsBridge } from './services/events.js';

await mongoose.connect(config.mongoUri);
console.log('MongoDB connected');

if (config.redisUrl) {
  const [queueDriver, eventsDriver] = await Promise.all([initAgentQueue(), initEventsBridge()]);
  console.log(`Redis connected: reply queue=${queueDriver}, live events=${eventsDriver}`);
}

const app = createApp();
app.listen(config.port, () => {
  console.log(`Closer API on http://localhost:${config.port}`);
  if (config.enableSimulator) console.log('Simulator enabled: POST /api/dev/simulate');
  if (config.devMode && process.env.DEV_AUTH_USER_ID) {
    const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(config.publicUrl);
    console.warn(
      local
        ? `[auth] DEV_MODE login bypass is ON: every request acts as ${process.env.DEV_AUTH_USER_ID}.`
        : `[auth] WARNING: DEV_MODE login bypass is ON and PUBLIC_URL (${config.publicUrl}) is not localhost. ` +
            'Anyone who can reach this server has full access without signing in. Use Clerk or turn DEV_MODE off.'
    );
  }
});

// Money Brief every morning (default 07:00 Lagos time) for yesterday, also sent to the owner's WhatsApp when configured.
cron.schedule(config.briefCron, () => generateAllBriefs({ sendWhatsApp: true }).catch(console.error), { timezone: config.timezone });

// Birthday greetings (default 09:00 Lagos time) for businesses that switched them on.
cron.schedule(
  config.birthdayCron,
  () =>
    runBirthdayCampaigns()
      .then((s) => s.sent && console.log(`[birthdays] sent ${s.sent}, failed ${s.failed}`))
      .catch(console.error),
  { timezone: config.timezone }
);

// Reminders for unpaid payment links (default every 15 minutes).
cron.schedule(
  config.followUpCron,
  () =>
    runFollowUps()
      .then((s) => s.sent && console.log(`[followups] sent ${s.sent}, failed ${s.failed}`))
      .catch(console.error),
  { timezone: config.timezone }
);
