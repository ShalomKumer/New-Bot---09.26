import type { Env } from '../../../platform/env.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import type { AddressClaimService } from '../address-claim/address-claim.service.js';
import type { RequestMeta } from '../auth.types.js';

/** Asking for a reset email, and redeeming its link. */
export interface PasswordResetService {
  /**
   * Asks for a reset email. It never says whether the address has an account, and neither does
   * anything about how it ends: an unknown address, a suspended account, a request inside the
   * cooldown and a sent email all resolve the same way (the audit log tells them apart).
   * The caller answers the client BEFORE awaiting this, so even the time it takes is no oracle.
   */
  request(email: string, meta: RequestMeta): Promise<void>;
  /**
   * Redeems a link and sets the new password. Every session of the account ends with it - refresh
   * sessions are revoked and the session version moves, so access tokens already out are dead too.
   * It does not sign anyone in. An account with two-factor on also needs its code, asked for before
   * the link is spent (a refused attempt costs the person nothing) - the link alone is a mailbox, and
   * a mailbox is what two-factor is meant not to be enough.
   */
  reset(
    token: string,
    password: string,
    twoFactorCode: string | undefined,
    meta: RequestMeta,
  ): Promise<void>;
}

/** What `createPasswordResetService` is built from. */
export interface PasswordResetDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  /** Where an account that never verified its address is sent instead of a reset link. */
  readonly addressClaims: AddressClaimService;
}
