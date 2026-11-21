import type { Env } from '../../../platform/env.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import type { RequestMeta } from '../../auth/auth.types.js';
import type { TwoFactorService } from '../../auth/two-factor/two-factor.service.js';
import type { RequestDeleteAccountInput } from '../account.schemas.js';

/** Asking to delete the account, and confirming it with the emailed link. */
export interface DeleteAccountService {
  /**
   * Asks to delete the signed-in account. Nothing is deleted: a single-use link is emailed to the account's
   * own address (with two-factor on, the code is needed first). Returns the address it went to.
   */
  request(
    userId: string,
    input: RequestDeleteAccountInput,
    meta: RequestMeta,
  ): Promise<{ readonly sentTo: string }>;
  /**
   * Redeems the link for the SIGNED-IN account it was issued to, and deletes the account at that moment:
   * the sessions die first, then the bots and their keys, then everything the map says to erase, then the
   * account. Irreversible.
   */
  confirm(userId: string, token: string, meta: RequestMeta): Promise<void>;
}

/** What `createDeleteAccountService` is built from. */
export interface DeleteAccountDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly twoFactor: TwoFactorService;
}
