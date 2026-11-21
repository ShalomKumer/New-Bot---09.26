import type { Env } from '../../../platform/env.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import type { PublicUser, RequestMeta } from '../auth.types.js';
import type { CorrectEmailInput } from './email-verification.schemas.js';

/** Sending the verification link, asking for it again, redeeming it, and correcting a mistyped address. */
export interface EmailVerificationService {
  /**
   * Issues a fresh link (every older one stops working) and emails it.
   * Rejects when the email cannot be sent; the caller decides what that means.
   */
  send(user: PublicUser, meta: RequestMeta): Promise<void>;
  /** `send` for a user who asked again: refuses verified accounts and enforces the cooldown. */
  resend(user: PublicUser, meta: RequestMeta): Promise<void>;
  /**
   * Redeems a link for the SIGNED-IN user. The link must have been issued to
   * this very account and address: proving you can read an inbox is not
   * enough, you must also be the person who registered with it. That closes
   * the classic pre-hijack, where an attacker registers with the victim's
   * email and waits for the victim to click the link.
   */
  verify(user: PublicUser, token: string, meta: RequestMeta): Promise<PublicUser>;
  /**
   * Corrects the address of a signed-in account that has NOT verified it yet - the person who
   * mistyped it at registration. It proves the person the way an email change does (the current
   * password, on the login lock), moves the address in one atomic write that only matches a still
   * unverified account on the address that was read, and mails a fresh link to the new address. The
   * address stays unverified until that link is opened: nothing here proves the inbox. Every link
   * issued for the old address dies. Sessions are NOT ended: an unverified account has nothing to
   * protect yet, and signing the person out mid-correction would only be in their way.
   */
  correctEmail(user: PublicUser, input: CorrectEmailInput, meta: RequestMeta): Promise<PublicUser>;
}

/** What `createEmailVerificationService` is built from. */
export interface EmailVerificationDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
}
