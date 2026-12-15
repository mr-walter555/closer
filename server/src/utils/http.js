export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Wrap async route handlers (Express 5 already forwards rejections, kept for clarity in helpers). */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function errorHandler(err, _req, res, _next) {
  const status = err.status || (err.name === 'ValidationError' ? 400 : err.name === 'CastError' ? 400 : 500);
  // The request logger (pino-http) writes this error, with its stack and request id, when the response ends.
  if (status >= 500) res.err = err;
  res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message, details: err.details });
}

/** Pick only allowed keys from an object (for safe updates). */
export function pick(obj = {}, keys) {
  return Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
}
