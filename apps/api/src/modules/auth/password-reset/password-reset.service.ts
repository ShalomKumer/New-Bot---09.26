import { createAuditService } from '../../audit/audit.service.js';
import { createTwoFactorService } from '../two-factor/two-factor.service.js';
import type { PasswordResetDependencies, PasswordResetService } from './password-reset.types.js';
import { createRequestPasswordReset } from './use-cases/request-reset.js';
import { createResetPassword } from './use-cases/reset-password.js';

// What the rest of the code imports from here. The pieces live in their own files (`password-reset.constants.ts`,
// `password-reset.errors.ts`, `password-reset.types.ts`, `password-reset-emails.ts`, `use-cases/`); this file stays the
// one door and builds the service from them.
export {
  PASSWORD_RESET_TTL_MINUTES,
  RESET_REQUEST_COOLDOWN_SECONDS,
} from './password-reset.constants.js';
export { InvalidResetTokenError } from './password-reset.errors.js';
export type { PasswordResetDependencies, PasswordResetService } from './password-reset.types.js';

/** Builds the password-reset service from its two use cases, each given the few things it needs. */
export const createPasswordResetService = ({
  env,
  logger,
  mailer,
  addressClaims,
}: PasswordResetDependencies): PasswordResetService => {
  const audit = createAuditService(logger);
  const twoFactor = createTwoFactorService({ env, logger, mailer });

  /** Always our own web app - never a host taken from the request. */
  const webUrl = (path: string): string => `${env.WEB_APP_URL.replace(/\/+$/, '')}${path}`;

  return {
    request: createRequestPasswordReset({ audit, mailer, addressClaims, webUrl }),
    reset: createResetPassword({ audit, logger, mailer, twoFactor }),
  };
};
