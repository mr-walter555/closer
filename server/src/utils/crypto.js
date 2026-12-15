import crypto from 'node:crypto';
import { moduleLogger } from '../logger.js';

/**
 * Field-level encryption for secrets stored in MongoDB (Meta tokens, the WhatsApp PIN, Paystack
 * keys). AES-256-GCM with a key from TOKEN_ENCRYPTION_KEY (32 random bytes, base64).
 *
 * Stored form: "enc:v1:" + base64(iv | authTag | ciphertext). Values without the prefix are
 * treated as plain text, so secrets saved before encryption was switched on keep working and are
 * encrypted the next time they're saved.
 *
 * Without a key: development stores plain text (with a warning); production refuses.
 */
const PREFIX = 'enc:v1:';
let warned = false;

function loadKey() {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
  return key;
}

export function encryptSecret(value) {
  if (value === undefined || value === null || value === '') return value;
  const text = String(value);
  if (text.startsWith(PREFIX)) return text;
  const key = loadKey();
  if (!key) {
    if (process.env.NODE_ENV === 'production') throw new Error('TOKEN_ENCRYPTION_KEY is required in production');
    if (!warned) {
      moduleLogger('crypto').warn(
        'TOKEN_ENCRYPTION_KEY is not set: secrets are stored unencrypted (development only).'
      );
      warned = true;
    }
    return text;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

export function decryptSecret(value) {
  if (typeof value !== 'string' || !value.startsWith(PREFIX)) return value;
  const key = loadKey();
  if (!key) throw new Error('A stored secret is encrypted but TOKEN_ENCRYPTION_KEY is not set');
  const buf = Buffer.from(value.slice(PREFIX.length), 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
}

/** Schema type for a secret: hidden from queries by default, encrypted at rest, decrypted on read. */
export const secretField = () => ({ type: String, select: false, get: decryptSecret, set: encryptSecret });

/** A random numeric PIN (the WhatsApp two-step verification PIN set when registering a number). */
export function randomPin(digits = 6) {
  return String(crypto.randomInt(0, 10 ** digits)).padStart(digits, '0');
}
