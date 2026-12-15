import { clerkClient, clerkMiddleware, getAuth } from '@clerk/express';
import { config } from '../config.js';
import { Business } from '../models/index.js';
import { HttpError } from '../utils/http.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('auth');

/**
 * Clerk session handling. For local testing without Clerk keys you can set
 * DEV_MODE=true plus DEV_AUTH_USER_ID (both ignored in production) and every request is treated as that user.
 */
const devUser = config.devMode ? process.env.DEV_AUTH_USER_ID : undefined;

// authorizedParties: only accept session tokens issued for our own dashboard address(es).
export const clerk = devUser
  ? (_req, _res, next) => next()
  : clerkMiddleware({ authorizedParties: config.clientOrigins });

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
 * Name and email for the signed-in user, from Clerk. In local dev without Clerk it returns
 * DEV_AUTH_NAME / DEV_AUTH_EMAIL (or placeholders). Never throws: the profile is nice-to-have.
 */
export async function getUserProfile(userId) {
  if (devUser) return { name: process.env.DEV_AUTH_NAME || 'Dev user', email: process.env.DEV_AUTH_EMAIL || '' };
  try {
    const u = await clerkClient.users.getUser(userId);
    const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || '';
    const email = u.primaryEmailAddress?.emailAddress || u.emailAddresses?.[0]?.emailAddress || '';
    return { name, email };
  } catch (err) {
    log.error({ err }, 'Clerk profile lookup failed');
    return { name: '', email: '' };
  }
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
