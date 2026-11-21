import type { AuditAction } from '@app/shared';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.types.js';
import { backupCodesRenewedEmail } from '../../auth/two-factor/backup-codes-email.js';
import {
  twoFactorChangedEmail,
  type TwoFactorChange,
} from '../../auth/two-factor/two-factor-changed-email.js';

export interface RecorderDependencies {
  readonly audit: AuditService;
}

/**
 * Builds the recorder of a refusal for one act: `recorder(action, userId, meta)` gives the `fail(reason, extra)` that
 * writes the failed attempt to the security log. Every use case takes one, and hands it to the password and code checks.
 */
export const createRecorder =
  ({ audit }: RecorderDependencies) =>
  (action: AuditAction, userId: string, meta: RequestMeta) =>
  (reason: string, extra: Record<string, unknown> = {}): void => {
    audit.record({
      action,
      outcome: 'failure',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { reason, ...extra },
    });
  };

export type Recorder = ReturnType<typeof createRecorder>;

export interface TellTheOwnerDependencies {
  readonly logger: Logger;
  readonly mailer: LetterMailer;
}

/** The owner hears of it. A mail outage must neither hold the answer nor turn it into a failure. */
export const createTellTheOwner =
  ({ logger, mailer }: TellTheOwnerDependencies) =>
  (
    user: { email: string; displayName: string },
    userId: string,
    change: TwoFactorChange | 'codes',
  ): void => {
    const at = new Date();
    void Promise.resolve()
      .then(() =>
        mailer.send(
          change === 'codes'
            ? backupCodesRenewedEmail(user, at)
            : twoFactorChangedEmail(user, change, at),
        ),
      )
      .catch((error: unknown) => {
        logger.error({ err: error, userId }, 'Failed to send the two-factor email');
      });
  };

export type TellTheOwner = ReturnType<typeof createTellTheOwner>;
