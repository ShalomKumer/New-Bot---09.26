import { z } from 'zod';
import { TIME_ID_CURSOR_PATTERN } from '../../platform/pagination/time-id-cursor.js';

/**
 * `GET /api/bots/:id/signals` and its operator's twin. One optional plain string: a parameter given twice, an operator object
 * (`?cursor[$ne]=x`) or any other parameter fails the schema.
 */
export const strategySignalsQuerySchema = z
  .object({
    cursor: z.string().regex(TIME_ID_CURSOR_PATTERN).optional(),
  })
  .strict();
export type StrategySignalsQuery = z.infer<typeof strategySignalsQuerySchema>;
