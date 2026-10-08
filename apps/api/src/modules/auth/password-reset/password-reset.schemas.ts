import { z } from 'zod';
import { emailSchema } from '../auth.schemas.js';
import { passwordSchema } from '../password.js';

/** 32 random bytes as base64url: exactly 43 characters of [A-Za-z0-9_-]. */
export const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const requestPasswordResetSchema = z.object({ email: emailSchema }).strict();
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;

export const resetPasswordSchema = z
  .object({
    token: z.string().regex(RESET_TOKEN_PATTERN, 'must be a reset token'),
    password: passwordSchema,
  })
  .strict();
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
