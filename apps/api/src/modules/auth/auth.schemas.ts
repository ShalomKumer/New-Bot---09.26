import { z } from 'zod';
import { legalAcceptanceSchema } from '@app/shared';
import { passwordContainsEmail, passwordSchema } from './password/password.js';

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const displayNameSchema = z.string().trim().min(2).max(80);
/** A password being proved again, not chosen: it may predate the policy, so only its size is bounded. */
export const currentPasswordSchema = z.string().min(1).max(128);

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    displayName: displayNameSchema,
    /** The versions of the terms and the privacy policy on the screen when the box was ticked. */
    legal: legalAcceptanceSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (passwordContainsEmail(value.password, value.email)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['password'],
        message: 'must not contain your email address',
      });
    }
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z
  .object({
    email: emailSchema,
    // Deliberately NOT the policy schema: a legacy or weak password must still
    // be able to log in. Only the length cap applies, to protect the hasher.
    password: z.string().min(1).max(128),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;
