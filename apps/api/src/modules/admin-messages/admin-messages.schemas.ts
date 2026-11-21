import { z } from 'zod';
import { contactReplySchema } from '@app/shared';
import { CURSOR_PATTERN } from '../admin-audit/admin-audit.schemas.js';
import { MESSAGE_STATES } from '../contact/contact-message.model.js';

/** The most messages one page holds. */
export const MESSAGES_PAGE_SIZE = 50;

export const messageStateSchema = z.enum(MESSAGE_STATES);

/**
 * `GET /api/admin/messages`. A parameter given twice, an operator object (`?state[$ne]=x`) and any other
 * parameter fail the schema. The cursor is the log's: the time of the last message in milliseconds, `_`, its id.
 */
export const listMessagesQuerySchema = z
  .object({
    state: messageStateSchema.default('open'),
    cursor: z.string().regex(CURSOR_PATTERN).optional(),
  })
  .strict();
export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;

/** `POST /api/admin/messages/:id/handled` takes nothing: marking is the whole request. */
export const markHandledBodySchema = z.object({}).strict();

/** `POST /api/admin/messages/:id/replies`: the text alone. Who wrote it is the session, and the person sees "התמיכה". */
export const supportReplyBodySchema = z.object({ text: contactReplySchema }).strict();
export type SupportReplyBody = z.infer<typeof supportReplyBodySchema>;
