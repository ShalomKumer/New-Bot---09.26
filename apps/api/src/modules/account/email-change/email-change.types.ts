import type { Env } from '../../../platform/env.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import type { PublicUser, RequestMeta, SessionIssuer } from '../../auth/auth.types.js';
import type { IssuedTokens } from '../../auth/session/cookies.js';
import type { TwoFactorService } from '../../auth/two-factor/two-factor.service.js';
import type { RequestEmailChangeInput } from '../account.schemas.js';

/** Asking for the address of the account to be changed, and redeeming the link sent to the new one. */
export interface EmailChangeService {
  /**
   * Asks for the address of the signed-in account to be changed. It proves the person the way a
   * password change does (the current password on the login lock, and the code when two-factor is
   * on), then emails a single-use link to the NEW address. Nothing about the account changes yet.
   * Returns the address the link went to.
   */
  request(
    userId: string,
    input: RequestEmailChangeInput,
    meta: RequestMeta,
  ): Promise<{ readonly pendingEmail: string }>;
  /**
   * Redeems the link for the SIGNED-IN account it was issued to: the address changes and counts as
   * verified (the link proves the inbox), every session of the account ends - this browser's too -
   * and a fresh one is returned for this browser, as after a password change.
   */
  confirm(
    userId: string,
    token: string,
    meta: RequestMeta,
  ): Promise<{ readonly user: PublicUser; readonly tokens: IssuedTokens }>;
}

/** What `createEmailChangeService` is built from. */
export interface EmailChangeDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly sessions: SessionIssuer;
  readonly twoFactor: TwoFactorService;
}
