import 'dotenv/config';

const env = process.env;
const DEV_VERIFY_TOKEN = 'closer-verify-token';
// Values that are placeholders, not secrets (the old default and the .env.example one).
const PLACEHOLDER_VERIFY_TOKENS = [DEV_VERIFY_TOKEN, 'pick-a-long-random-string'];

/**
 * Settings production must not run without. Returns a list of problems (empty = fine);
 * index.js refuses to start in production when there are any.
 */
export function productionConfigProblems(e = process.env) {
  const problems = [];
  const token = e.META_VERIFY_TOKEN || '';
  if (!token || PLACEHOLDER_VERIFY_TOKENS.includes(token) || token.length < 16) {
    problems.push(
      'META_VERIFY_TOKEN must be set to a long random string (at least 16 characters, not the example value).'
    );
  }
  if (!e.META_APP_SECRET) problems.push('META_APP_SECRET must be set, or Meta webhooks cannot be verified.');
  return problems;
}

export const config = {
  port: Number(env.PORT || 4000),
  nodeEnv: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/closer',
  clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
  // CLIENT_ORIGIN may list several dashboard addresses, comma-separated (CORS + Clerk authorized parties).
  clientOrigins: (env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean),
  publicUrl: env.PUBLIC_URL || 'http://localhost:4000',

  // AI provider. DeepSeek speaks the Anthropic Messages API, so the same SDK and tools work.
  // AI_PROVIDER wins; otherwise DeepSeek is picked when DEEPSEEK_API_KEY is set, else Anthropic.
  ai: (() => {
    const provider =
      env.AI_PROVIDER === 'anthropic' || env.AI_PROVIDER === 'deepseek'
        ? env.AI_PROVIDER
        : env.DEEPSEEK_API_KEY
          ? 'deepseek'
          : 'anthropic';
    if (provider === 'deepseek') {
      return {
        provider,
        apiKey: env.DEEPSEEK_API_KEY,
        baseURL: env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/anthropic',
        model: env.DEEPSEEK_MODEL || 'deepseek-flash',
        briefModel: env.DEEPSEEK_BRIEF_MODEL || env.DEEPSEEK_MODEL || 'deepseek-flash',
      };
    }
    return {
      provider,
      apiKey: env.ANTHROPIC_API_KEY,
      baseURL: env.ANTHROPIC_BASE_URL || undefined,
      model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
      briefModel: env.ANTHROPIC_BRIEF_MODEL || env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    };
  })(),

  meta: {
    // One Meta app serves every business; per-business tokens live in the DB.
    appId: env.META_APP_ID,
    appSecret: env.META_APP_SECRET,
    // Required outside DEV_MODE (production refuses to start without a real one; see productionConfigProblems).
    verifyToken: env.META_VERIFY_TOKEN || (env.DEV_MODE === 'true' ? DEV_VERIFY_TOKEN : ''),
    graphVersion: env.META_GRAPH_VERSION || 'v27.0',
    // Facebook Login for Business configuration ids (App Dashboard → Facebook Login for Business → Configurations)
    whatsappConfigId: env.META_WHATSAPP_CONFIG_ID, // login variation "Embedded Signup" with WhatsApp products
    pagesConfigId: env.META_PAGES_CONFIG_ID, // Messenger + Instagram messaging permissions
  },

  // TikTok Business Messaging API (business-api.tiktok.com/portal/apps). One app serves every business.
  tiktok: {
    appId: env.TIKTOK_APP_ID,
    appSecret: env.TIKTOK_APP_SECRET,
    apiVersion: env.TIKTOK_API_VERSION || 'v1.3',
  },

  // Fallback Paystack key if a business hasn't saved its own.
  paystackSecretKey: env.PAYSTACK_SECRET_KEY,

  briefCron: env.BRIEF_CRON || '0 7 * * *',
  birthdayCron: env.BIRTHDAY_CRON || '0 9 * * *',
  followUpCron: env.FOLLOW_UP_CRON || '*/15 * * * *',
  timezone: env.TZ_NAME || 'Africa/Lagos',

  // Optional voice-note transcription (OpenAI-compatible /audio/transcriptions endpoint).
  transcription: {
    apiKey: env.TRANSCRIPTION_API_KEY || env.OPENAI_API_KEY,
    baseUrl: (env.TRANSCRIPTION_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: env.TRANSCRIPTION_MODEL || 'whisper-1',
  },

  // Defaults for WhatsApp template campaigns (override per business in Settings where supported).
  briefTemplateName: env.BRIEF_TEMPLATE_NAME || 'money_brief',
  briefTemplateLang: env.BRIEF_TEMPLATE_LANG || 'en_US',
  birthdayTemplateName: env.BIRTHDAY_TEMPLATE_NAME || 'birthday_greeting',
  birthdayTemplateLang: env.BIRTHDAY_TEMPLATE_LANG || 'en_US',

  // Optional Redis for multi-instance reply queue + live events (e.g. redis://127.0.0.1:6379).
  redisUrl: env.REDIS_URL || '',

  // Dev conveniences (DEV_AUTH_USER_ID login bypass, simulator, fake checkout) are off unless
  // DEV_MODE=true is set explicitly, and never on when NODE_ENV=production. Fails closed.
  devMode: env.DEV_MODE === 'true' && env.NODE_ENV !== 'production',

  // Lets you test the whole flow without Meta: POST /api/dev/simulate. Needs DEV_MODE=true.
  enableSimulator: env.DEV_MODE === 'true' && env.NODE_ENV !== 'production' && env.ENABLE_SIMULATOR !== 'false',
};
