import type { Request } from 'express';
import type { RequestMeta } from './auth.service.js';

/** What the audit log records about the caller. Never the body, never cookies. */
export const metaOf = (req: Request): RequestMeta => ({
  ip: req.ip,
  userAgent: req.get('user-agent'),
});
