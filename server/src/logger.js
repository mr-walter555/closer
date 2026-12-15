import 'dotenv/config';
import pino from 'pino';

/**
 * One shared logger. Production writes one JSON object per line (searchable by level, module,
 * reqId and so on in any log tool); a developer's terminal gets readable coloured lines instead.
 * LOG_LEVEL: fatal, error, warn, info (default), debug, trace or silent.
 */
const level = process.env.LOG_LEVEL || 'info';
const pretty = process.env.NODE_ENV !== 'production' && process.stdout.isTTY && level !== 'silent';

export const logger = pino({
  level,
  // Never write credentials to the logs, even if a header object is logged by mistake.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-hub-signature-256"]',
      'req.headers["x-paystack-signature"]',
      'req.headers["tiktok-signature"]',
    ],
    censor: '[redacted]',
  },
  transport: pretty
    ? { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' } }
    : undefined,
});

/** A logger whose lines carry `module: name`, e.g. moduleLogger('agent'). */
export const moduleLogger = (name) => logger.child({ module: name });
