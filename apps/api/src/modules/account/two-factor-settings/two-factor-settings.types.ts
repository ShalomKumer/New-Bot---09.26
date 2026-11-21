import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import type { PublicUser, RequestMeta, SessionIssuer } from '../../auth/auth.types.js';
import type { IssuedTokens } from '../../auth/session/cookies.js';
import type { TwoFactorService } from '../../auth/two-factor/two-factor.service.js';
import type {
  DisableTwoFactorInput,
  EnableTwoFactorInput,
  RegenerateBackupCodesInput,
  StartTwoFactorSetupInput,
} from '../account.schemas.js';

/** What the person needs to enrol an authenticator app. */
export interface TwoFactorSetup {
  /** The shared secret as the base32 text an authenticator app takes. Shown once, here. */
  readonly secret: string;
  /** The same, as the `otpauth://` link a QR code carries. */
  readonly otpauthUrl: string;
}

/** The account after a change, and the fresh sign-in for this browser (every other one was ended). */
export interface TwoFactorSettingsResult {
  readonly user: PublicUser;
  readonly tokens: IssuedTokens;
}

/** Turning it on also hands out the first set of backup codes: shown here, once, and never again. */
export interface TwoFactorEnabledResult extends TwoFactorSettingsResult {
  readonly backupCodes: readonly string[];
}

/** A new set of backup codes, shown once. */
export interface BackupCodesResult {
  readonly backupCodes: readonly string[];
}

/** Turning two-factor on and off, and renewing its backup codes. */
export interface TwoFactorSettingsService {
  /**
   * Starts turning two-factor on: needs the current password (a stolen session must not be able to
   * plant its own authenticator), makes a secret and keeps it PENDING. Nothing is on until `enable`.
   */
  setup(
    userId: string,
    input: StartTwoFactorSetupInput,
    meta: RequestMeta,
  ): Promise<TwoFactorSetup>;
  /**
   * Turns it on, with the first code from the app. Ends every session of the account and returns a
   * fresh one for this browser - so a session that was open before cannot outlive the second factor.
   * The ten backup codes are stored (as hashes) in the same write and returned here, once.
   */
  enable(
    userId: string,
    input: EnableTwoFactorInput,
    meta: RequestMeta,
  ): Promise<TwoFactorEnabledResult>;
  /**
   * A new set of ten backup codes, replacing the old set at once. Both factors, like turning it off.
   * Sessions are NOT ended (nothing about who can sign in changed); the owner is emailed.
   */
  regenerateBackupCodes(
    userId: string,
    input: RegenerateBackupCodesInput,
    meta: RequestMeta,
  ): Promise<BackupCodesResult>;
  /** Turns it off: the password AND a code, then the same end of every other session. */
  disable(
    userId: string,
    input: DisableTwoFactorInput,
    meta: RequestMeta,
  ): Promise<TwoFactorSettingsResult>;
}

/** What `createTwoFactorSettingsService` is built from. */
export interface TwoFactorSettingsDependencies {
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly sessions: SessionIssuer;
  readonly twoFactor: TwoFactorService;
}
