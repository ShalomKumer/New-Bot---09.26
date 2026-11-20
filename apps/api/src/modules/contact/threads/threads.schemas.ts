import { z } from 'zod';
import { contactReplySchema } from '@app/shared';
import { CURSOR_PATTERN } from '../../admin-audit/admin-audit.schemas.js';

/** The most conversations one page of the person's list holds. */
export const THREADS_PAGE_SIZE = 50;

/**
 * `GET /api/contact/me/threads`. The cursor is the inbox's: the time of the last message of the last conversation in milliseconds,
 * `_`, its id. Any other parameter, a parameter given twice or an operator object fails the schema.
 */
export const listThreadsQuerySchema = z
  .object({ cursor: z.string().regex(CURSOR_PATTERN).optional() })
  .strict();
export type ListThreadsQuery = z.infer<typeof listThreadsQuerySchema>;

/** `POST /api/contact/me/threads/:id/replies`: the text alone. Who wrote it is the session, and the time is the server's. */
export const personReplyBodySchema = z.object({ text: contactReplySchema }).strict();
export type PersonReplyBody = z.infer<typeof personReplyBodySchema>;

/**
 * `POST /api/contact/me/threads/:id/read`: the time of the last message the page SHOWED (the `lastAt` it was given). An answer that
 * came after the page was drawn stays new, so a reply nobody saw is never marked read.
 */
export const markReadBodySchema = z.object({ lastAt: z.string().datetime() }).strict();
export type MarkReadBody = z.infer<typeof markReadBodySchema>;
