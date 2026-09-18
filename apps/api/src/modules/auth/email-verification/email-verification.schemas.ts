import { z } from 'zod';

/** 32 random bytes as base64url: exactly 43 characters of [A-Za-z0-9_-]. */
export const VERIFICATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const verifyEmailSchema = z
  .object({
    token: z.string().regex(VERIFICATION_TOKEN_PATTERN, 'must be a verification token'),
  })
  .strict();
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

/** The resend route takes no data, but still requires a JSON body (CSRF defence). */
export const resendVerificationSchema = z.object({}).strict();
