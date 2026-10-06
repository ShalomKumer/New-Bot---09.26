import { z } from 'zod';
import { exchangeIdSchema } from '@app/shared';

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'must be a valid id');

const labelSchema = z.string().trim().min(1).max(80);

/**
 * Starting a bot: the strategy and the sub-account it runs on, key included. There is no account
 * without a bot, so the two are created together or not at all.
 */
export const createConnectionSchema = z
  .object({
    botId: objectIdSchema,
    exchange: exchangeIdSchema,
    label: labelSchema,
    subAccountRef: z.string().trim().min(1).max(200),
    // Trimmed: a key pasted with a trailing space or newline is the same key, and the value that
    // is verified with the exchange is the value that is stored.
    apiKey: z.string().trim().min(10).max(256),
    apiSecret: z.string().trim().min(10).max(256),
  })
  .strict();
export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;

/** Renaming the sub-account behind a bot. Only the label: nothing else about it can change here. */
export const renameConnectionAccountSchema = z.object({ label: labelSchema }).strict();
export type RenameConnectionAccountInput = z.infer<typeof renameConnectionAccountSchema>;

/**
 * `disabled` is deliberately not a valid input here - it is a system-only
 * state (see USER_CONNECTION_STATUS_TRANSITIONS in @app/shared), so a request
 * for it is rejected at validation instead of reaching the transition check.
 */
export const changeConnectionStatusSchema = z
  .object({ status: z.enum(['active', 'paused']) })
  .strict();
export type ChangeConnectionStatusInput = z.infer<typeof changeConnectionStatusSchema>;
