import { createAuditService } from '../../audit/audit.service.js';
import type { EmailChangeDependencies, EmailChangeService } from './email-change.types.js';
import { createConfirmChange } from './use-cases/confirm-change.js';
import { createRequestChange } from './use-cases/request-change.js';

// What the rest of the code imports from here. The pieces live in their own files (`email-change.constants.ts`,
// `.errors.ts`, `.types.ts`, `use-cases/`); this file stays the one door and builds the service from them.
export {
  EMAIL_CHANGE_COOLDOWN_SECONDS,
  EMAIL_CHANGE_TTL_MINUTES,
  EMAIL_CHANGE_UNDO_TTL_DAYS,
} from './email-change.constants.js';
export {
  EmailChangeCooldownError,
  EmailChangeNotSentError,
  InvalidEmailChangeTokenError,
} from './email-change.errors.js';
export type { EmailChangeDependencies, EmailChangeService } from './email-change.types.js';

/** Builds the email-change service from its two use cases, each given the few things it needs. */
export const createEmailChangeService = ({
  env,
  logger,
  mailer,
  sessions,
  twoFactor,
}: EmailChangeDependencies): EmailChangeService => {
  const audit = createAuditService(logger);

  /** Always our own web app - never a host taken from the request. */
  const confirmUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/account/confirm-email?token=${encodeURIComponent(token)}`;

  /** Always our own web app. The token is in the fragment, which no server ever sees (like a reset link). */
  const undoUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/undo-email-change#token=${encodeURIComponent(token)}`;

  return {
    request: createRequestChange({ audit, logger, mailer, twoFactor, confirmUrl }),
    confirm: createConfirmChange({ audit, logger, mailer, sessions, undoUrl }),
  };
};
