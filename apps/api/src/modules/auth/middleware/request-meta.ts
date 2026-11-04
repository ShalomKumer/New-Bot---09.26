import type { Request } from 'express';
import type { RequestMeta } from '../auth.service.js';

/**
 * The widest address and browser string the log and the sessions store (their schemas' `maxlength`).
 * A browser string is whatever the client sends - a header can be kilobytes - and a value the schema
 * refuses is a record that is not written: an entry for a look at someone's data, or a sign-in, that
 * silently never reaches the log. So it is cut here, once, for every caller.
 */
export const MAX_USER_AGENT_LENGTH = 400;
export const MAX_IP_LENGTH = 64;

/** What the audit log records about the caller. Never the body, never cookies. */
export const metaOf = (req: Request): RequestMeta => ({
  ip: req.ip?.slice(0, MAX_IP_LENGTH),
  userAgent: req.get('user-agent')?.slice(0, MAX_USER_AGENT_LENGTH),
});
