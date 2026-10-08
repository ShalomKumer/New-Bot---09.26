import { z } from 'zod';

/** What an authenticator app shows: six digits. Spaces around it are the person's, not part of it. */
export const twoFactorCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'must be the six-digit code');

export const completeTwoFactorLoginSchema = z.object({ code: twoFactorCodeSchema }).strict();
export type CompleteTwoFactorLoginInput = z.infer<typeof completeTwoFactorLoginSchema>;
