import { clerkMiddleware, getAuth } from '@clerk/express';
import { config } from '../config.js';
import { Business } from '../models/index.js';
import { HttpError } from '../utils/http.js';

/**
 * Clerk session handling. For local testing without Clerk keys you can set
 * DEV_AUTH_USER_ID (ignored in production) and every request is treated as that user.
 */
const devUser = !config.isProd ? process.env.DEV_AUTH_USER_ID : undefined;

export const clerk = devUser ? (_req, _res, next) => next() : clerkMiddleware();

export function requireUser(req, _res, next) {
  if (devUser) {
    req.userId = devUser;
    return next();
  }
  const { userId } = getAuth(req);
  if (!userId) return next(new HttpError(401, 'Sign in required'));
  req.userId = userId;
  next();
}

/**
 * Loads the business the request acts on. The client sends X-Business-Id;
 * if missing we fall back to the first business the user can access.
 */
export async function loadBusiness(req, _res, next) {
  try {
    const id = req.get('x-business-id');
    const access = { $or: [{ ownerId: req.userId }, { memberIds: req.userId }] };
    const business = id
      ? await Business.findOne({ _id: id, ...access })
      : await Business.findOne(access).sort({ createdAt: 1 });
    if (!business) throw new HttpError(404, 'No business found. Create one first.');
    req.business = business;
    next();
  } catch (err) {
    next(err.name === 'CastError' ? new HttpError(400, 'Invalid business id') : err);
  }
}
