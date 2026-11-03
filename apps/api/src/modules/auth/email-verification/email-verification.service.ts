import { createAuditService } from '../../audit/audit.service.js';
import type {
  EmailVerificationDependencies,
  EmailVerificationService,
} from './email-verification.types.js';
import { createCorrectEmail } from './use-cases/correct-email.js';
import { createResendVerification } from './use-cases/resend.js';
import { createSendVerification } from './use-cases/send.js';
import { createVerifyEmail } from './use-cases/verify.js';

// What the rest of the code imports from here. The pieces live in their own files (`email-verification.constants.ts`,
// `.errors.ts`, `.types.ts`, `email-verification-email.ts`, `use-cases/`); this file stays the one door and builds the
// service from them.
export {
  EMAIL_VERIFICATION_TTL_HOURS,
  RESEND_COOLDOWN_SECONDS,
} from './email-verification.constants.js';
export {
  EmailAlreadyVerifiedError,
  InvalidVerificationTokenError,
  VerificationCooldownError,
} from './email-verification.errors.js';
export type {
  EmailVerificationDependencies,
  EmailVerificationService,
} from './email-verification.types.js';

/** Builds the email-verification service from its four use cases, each given the few things it needs. */
export const createEmailVerificationService = ({
  env,
  logger,
  mailer,
}: EmailVerificationDependencies): EmailVerificationService => {
  const audit = createAuditService(logger);

  /** Always our own web app - never a host taken from the request. */
  const verificationUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/verify-email?token=${encodeURIComponent(token)}`;

  const send = createSendVerification({ audit, mailer, verificationUrl });

  return {
    send,
    resend: createResendVerification({ audit, send }),
    verify: createVerifyEmail({ audit }),
    correctEmail: createCorrectEmail({ audit, logger, send }),
  };
};
