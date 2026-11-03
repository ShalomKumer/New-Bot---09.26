import { z } from 'zod';
import { legalAcceptanceSchema } from '@app/shared';
import { displayNameSchema } from '../auth.schemas.js';
import { passwordSchema } from '../password/password.js';
import { VERIFICATION_TOKEN_PATTERN } from '../email-verification/email-verification.schemas.js';

/**
 * The page the emailed link opens. The name and the password are chosen HERE, with the link in hand -
 * never taken from the registration that asked for the link, which a stranger may have filled in.
 */
export const claimAddressSchema = z
  .object({
    token: z.string().regex(VERIFICATION_TOKEN_PATTERN, 'must be an address-claim token'),
    password: passwordSchema,
    displayName: displayNameSchema,
    /** The versions of the terms and the privacy policy on the screen when the box was ticked. */
    legal: legalAcceptanceSchema,
  })
  .strict();
export type ClaimAddressInput = z.infer<typeof claimAddressSchema>;
