import type { RequestHandler } from 'express';
import type { Env } from '../../platform/env.js';
import { userRateLimit } from '../auth/middleware/rate-limit.js';
import { ADMIN_LOOK_BUDGET, ADMIN_LOOK_WINDOW_MINUTES } from './admin-looks.constants.js';

/**
 * ONE budget for all the operator's looks at people, kept for each admin account (never the address). It is made once, in `app.ts`, and
 * handed to every router that reads people, so a look at the list, at a person, at the log or at the inbox all spend the same budget:
 * a stolen session gains nothing by switching from one window to another. It goes AFTER `requireAuth` and `requireRole('admin')`
 * (it keys on the account, and a request that is refused there is never counted), and it is not put on the bar's count of waiting
 * conversations, which the page asks on every navigation and which names nobody. A refusal is `429 TOO_MANY_REQUESTS`: a code, no text.
 */
export const createAdminLookLimit = (env: Env): RequestHandler =>
  userRateLimit(env, ADMIN_LOOK_BUDGET, ADMIN_LOOK_WINDOW_MINUTES);
