import 'dotenv/config';

const env = process.env;

export const config = {
  port: Number(env.PORT || 4000),
  nodeEnv: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/closer',
  clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
  publicUrl: env.PUBLIC_URL || 'http://localhost:4000',

  anthropic: {
    apiKey: env.ANTHROPIC_API_KEY,
    model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    briefModel: env.ANTHROPIC_BRIEF_MODEL || env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  },

  meta: {
    // One Meta app serves every business; per-business tokens live in the DB.
    appSecret: env.META_APP_SECRET,
    verifyToken: env.META_VERIFY_TOKEN || 'closer-verify-token',
    graphVersion: env.META_GRAPH_VERSION || 'v23.0',
  },

  // Fallback Paystack key if a business hasn't saved its own.
  paystackSecretKey: env.PAYSTACK_SECRET_KEY,

  briefCron: env.BRIEF_CRON || '0 7 * * *',
  timezone: env.TZ_NAME || 'Africa/Lagos',

  // Lets you test the whole flow without Meta: POST /api/dev/simulate
  enableSimulator: env.ENABLE_SIMULATOR === 'true' || env.NODE_ENV !== 'production',
};
