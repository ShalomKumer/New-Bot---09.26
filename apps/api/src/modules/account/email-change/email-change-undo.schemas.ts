import { z } from 'zod';
import { VERIFICATION_TOKEN_PATTERN } from '../../auth/email-verification/email-verification.schemas.js';
import { passwordSchema } from '../../auth/password/password.js';
import { twoFactorCodeSchema } from '../../auth/two-factor/two-factor.schemas.js';

/** The link's token (32 random bytes as base64url), the password to set, and the code when two-factor is on. */
export const undoEmailChangeSchema = z
  .object({
    token: z.string().regex(VERIFICATION_TOKEN_PATTERN, 'must be an undo token'),
    password: passwordSchema,
    /** Required (by the service, not here) when the account has two-factor on. */
    twoFactorCode: twoFactorCodeSchema.optional(),
  })
  .strict();
export type UndoEmailChangeInput = z.infer<typeof undoEmailChangeSchema>;
