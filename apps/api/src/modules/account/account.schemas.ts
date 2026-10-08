import { z } from 'zod';
import { displayNameSchema } from '../auth/auth.schemas.js';
import { passwordSchema } from '../auth/password.js';

export const updateAccountSchema = z.object({ displayName: displayNameSchema }).strict();
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const changePasswordSchema = z
  .object({
    // Deliberately NOT the policy schema: the current password may predate the policy. Only the
    // length cap applies, to protect the hasher.
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.newPassword === value.currentPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['newPassword'],
        message: 'must differ from the current password',
      });
    }
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** The action has no input, but the body is still checked: nothing unexpected gets through. */
export const endOtherSessionsSchema = z.object({}).strict();
