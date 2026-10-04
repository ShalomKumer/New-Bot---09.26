import { z } from 'zod';
import { exchangeIdSchema } from '@app/shared';

const labelSchema = z.string().trim().min(1).max(80);

export const createExchangeAccountSchema = z
  .object({
    exchange: exchangeIdSchema,
    label: labelSchema,
    subAccountRef: z.string().trim().min(1).max(200),
    // Trimmed: a key pasted with a trailing space or newline is the same key, and the value that
    // is verified with the exchange is the value that is stored.
    apiKey: z.string().trim().min(10).max(256),
    apiSecret: z.string().trim().min(10).max(256),
  })
  .strict();
export type CreateExchangeAccountInput = z.infer<typeof createExchangeAccountSchema>;

export const updateExchangeAccountSchema = z.object({ label: labelSchema }).strict();
export type UpdateExchangeAccountInput = z.infer<typeof updateExchangeAccountSchema>;
