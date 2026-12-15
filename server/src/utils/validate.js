import { HttpError } from './http.js';

/**
 * Small request checks. Each throws a 400 with a clear message, so bad input never becomes a
 * 500 or bad data in the database. Absent values (undefined) are always allowed: routes only
 * check what the client actually sent.
 */
const bad = (message) => new HttpError(400, message);
const present = (v) => v !== undefined;

/** Text fields with a maximum length. `limits` is { field: maxChars }. null is allowed (clears the field). */
export function checkText(obj = {}, limits) {
  for (const [field, max] of Object.entries(limits)) {
    const v = obj?.[field];
    if (!present(v) || v === null) continue;
    if (typeof v !== 'string') throw bad(`${field} must be text`);
    if (v.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  }
}

/** A number in range. `integer` rejects fractions; `nullable` allows null (e.g. stock not tracked). */
export function checkNumber(value, field, { min = -Infinity, max = Infinity, integer = false, nullable = false } = {}) {
  if (!present(value)) return;
  if (value === null) {
    if (nullable) return;
    throw bad(`${field} is required`);
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) throw bad(`${field} must be a number`);
  if (integer && !Number.isInteger(value)) throw bad(`${field} must be a whole number`);
  if (value < min || value > max) throw bad(`${field} must be between ${min} and ${max}`);
}

/** A list of short strings. */
export function checkStringList(value, field, { maxItems = 100, maxLength = 100 } = {}) {
  if (!present(value)) return;
  if (!Array.isArray(value)) throw bad(`${field} must be a list`);
  if (value.length > maxItems) throw bad(`${field} can have at most ${maxItems} items`);
  for (const item of value) {
    if (typeof item !== 'string') throw bad(`${field} must be a list of text`);
    if (item.length > maxLength) throw bad(`Each ${field} entry must be at most ${maxLength} characters`);
  }
}

/** A web link. Empty string or null clears it. `allowHttp` permits plain http (otherwise https only). */
export function checkUrl(value, field, { allowHttp = true } = {}) {
  if (!present(value) || value === null || value === '') return;
  if (typeof value !== 'string' || value.length > 2048) throw bad(`${field} must be a web link`);
  let url;
  try {
    url = new URL(value);
  } catch {
    throw bad(`${field} must be a web link`);
  }
  const ok = url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
  if (!ok) throw bad(`${field} must start with ${allowHttp ? 'http:// or https://' : 'https://'}`);
}

/** A boolean flag. */
export function checkBoolean(value, field) {
  if (present(value) && typeof value !== 'boolean') throw bad(`${field} must be true or false`);
}
