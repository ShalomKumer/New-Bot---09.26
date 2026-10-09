import { z } from 'zod';
import { BACKUP_CODE_SHAPE, TOTP_CODE_SHAPE } from './backup-codes.js';

/** Only the app's six digits - for the first code of a setup, where a backup code has no meaning yet. */
export const totpCodeSchema = z
  .string()
  .trim()
  .regex(TOTP_CODE_SHAPE, 'must be the six-digit code');

/**
 * What a person types where a second factor is asked: the six digits an authenticator app shows, or
 * one of the ten backup codes (`xxxxx-xxxxx`, in any case, dashes and spaces optional). The service
 * tells them apart by shape. Spaces around it are the person's, not part of it.
 */
export const twoFactorCodeSchema = z
  .string()
  .trim()
  .max(32)
  .refine((value) => TOTP_CODE_SHAPE.test(value) || BACKUP_CODE_SHAPE.test(value), {
    message: 'must be the six-digit code or a backup code',
  });

export const completeTwoFactorLoginSchema = z.object({ code: twoFactorCodeSchema }).strict();
export type CompleteTwoFactorLoginInput = z.infer<typeof completeTwoFactorLoginSchema>;
