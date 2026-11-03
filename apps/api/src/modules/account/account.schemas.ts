import { z } from 'zod';
import { currentPasswordSchema, displayNameSchema, emailSchema } from '../auth/auth.schemas.js';
import { VERIFICATION_TOKEN_PATTERN } from '../auth/email-verification/email-verification.schemas.js';
import { passwordSchema } from '../auth/password/password.js';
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

/** A new address for the account. Same proof as a password change, and the code when two-factor is on. */
export const requestEmailChangeSchema = z
  .object({
    newEmail: emailSchema,
    currentPassword: currentPasswordSchema,
    /** Required (by the service, not here) when the account has two-factor on. */
    twoFactorCode: twoFactorCodeSchema.optional(),
  })
  .strict();
export type RequestEmailChangeInput = z.infer<typeof requestEmailChangeSchema>;

/** The link's token, from the page the link opens (it holds 32 random bytes as base64url). */
export const confirmEmailChangeSchema = z
  .object({
    token: z.string().regex(VERIFICATION_TOKEN_PATTERN, 'must be a confirmation token'),
  })
  .strict();
export type ConfirmEmailChangeInput = z.infer<typeof confirmEmailChangeSchema>;

/** Asking for a copy of one's own data. The code is required (by the service, not here) when two-factor is on. */
export const requestDataExportSchema = z
  .object({ twoFactorCode: twoFactorCodeSchema.optional() })
  .strict();
export type RequestDataExportInput = z.infer<typeof requestDataExportSchema>;

/** The link's token, from the page the link opens (it holds 32 random bytes as base64url). */
export const downloadDataExportSchema = z
  .object({
    token: z.string().regex(VERIFICATION_TOKEN_PATTERN, 'must be a data-export token'),
  })
  .strict();
export type DownloadDataExportInput = z.infer<typeof downloadDataExportSchema>;

/** Asking to delete one's own account. The code is required (by the service, not here) when two-factor is on. */
export const requestDeleteAccountSchema = z
  .object({ twoFactorCode: twoFactorCodeSchema.optional() })
  .strict();
export type RequestDeleteAccountInput = z.infer<typeof requestDeleteAccountSchema>;

/** The link's token, from the page the link opens (it holds 32 random bytes as base64url). */
export const confirmDeleteAccountSchema = z
  .object({
    token: z.string().regex(VERIFICATION_TOKEN_PATTERN, 'must be an account-deletion token'),
  })
  .strict();
export type ConfirmDeleteAccountInput = z.infer<typeof confirmDeleteAccountSchema>;

/** The action has no input, but the body is still checked: nothing unexpected gets through. */
export const endOtherSessionsSchema = z.object({}).strict();
