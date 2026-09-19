import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'must be a valid id');

export const createConnectionSchema = z
  .object({
    botId: objectIdSchema,
    exchangeAccountId: objectIdSchema,
  })
  .strict();
export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;

/**
 * `disabled` is deliberately not a valid input here - it is a system-only
 * state (see USER_CONNECTION_STATUS_TRANSITIONS in @app/shared), so a request
 * for it is rejected at validation instead of reaching the transition check.
 */
export const changeConnectionStatusSchema = z
  .object({ status: z.enum(['active', 'paused']) })
  .strict();
export type ChangeConnectionStatusInput = z.infer<typeof changeConnectionStatusSchema>;
