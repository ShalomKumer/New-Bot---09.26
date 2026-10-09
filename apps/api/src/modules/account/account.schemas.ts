import { z } from 'zod';
import { displayNameSchema } from '../auth/auth.schemas.js';
import { passwordSchema } from '../auth/password.js';
import { totpCodeSchema, twoFactorCodeSchema } from '../auth/two-factor/two-factor.schemas.js';

export const updateAccountSchema = z.object({ displayName: displayNameSchema }).strict();
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const changePasswordSchema = z
  .object({
    // Deliberately NOT the policy schema: the current password may predate the policy. Only the
    // length cap applies, to protect the hasher.
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
    /** Required (by the service, not here) when the account has two-factor on. */
    twoFactorCode: twoFactorCodeSchema.optional(),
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

/** The first password of an account that signed in with Google only: nothing to compare it with. */
export const addPasswordSchema = z.object({ newPassword: passwordSchema }).strict();
export type AddPasswordInput = z.infer<typeof addPasswordSchema>;

const currentPasswordSchema = z.string().min(1).max(128);

export const startTwoFactorSetupSchema = z
  .object({ currentPassword: currentPasswordSchema })
  .strict();
export type StartTwoFactorSetupInput = z.infer<typeof startTwoFactorSetupSchema>;

export const enableTwoFactorSchema = z.object({ code: totpCodeSchema }).strict();
export type EnableTwoFactorInput = z.infer<typeof enableTwoFactorSchema>;

export const disableTwoFactorSchema = z
  .object({ currentPassword: currentPasswordSchema, code: twoFactorCodeSchema })
  .strict();
export type DisableTwoFactorInput = z.infer<typeof disableTwoFactorSchema>;

/** A new set of backup codes: both factors, like turning it off. */
export const regenerateBackupCodesSchema = z
  .object({ currentPassword: currentPasswordSchema, code: twoFactorCodeSchema })
  .strict();
export type RegenerateBackupCodesInput = z.infer<typeof regenerateBackupCodesSchema>;

/** The action has no input, but the body is still checked: nothing unexpected gets through. */
export const endOtherSessionsSchema = z.object({}).strict();
