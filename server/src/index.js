import mongoose from 'mongoose';
import cron from 'node-cron';
import { config } from './config.js';
import { createApp } from './app.js';
import { generateAllBriefs } from './services/brief.js';

await mongoose.connect(config.mongoUri);
console.log('MongoDB connected');

const app = createApp();
app.listen(config.port, () => {
  console.log(`Closer API on http://localhost:${config.port}`);
  if (config.enableSimulator) console.log('Simulator enabled: POST /api/dev/simulate');
});

// Money Brief every morning (default 07:00 Lagos time) for yesterday.
cron.schedule(config.briefCron, () => generateAllBriefs().catch(console.error), { timezone: config.timezone });
