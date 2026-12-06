import { z } from 'zod';
import { TIME_ID_CURSOR_PATTERN } from '../../platform/pagination/time-id-cursor.js';

/**
 * `GET /api/bot-trades/:id`. One optional plain string: a parameter given twice, an operator object (`?cursor[$ne]=x`) or any other
 * parameter fails the schema.
 */
export const botTradesQuerySchema = z
  .object({
    cursor: z.string().regex(TIME_ID_CURSOR_PATTERN).optional(),
  })
  .strict();
export type BotTradesQuery = z.infer<typeof botTradesQuerySchema>;
