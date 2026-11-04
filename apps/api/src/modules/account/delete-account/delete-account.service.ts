import { loadEncryptionKey } from '../../../platform/crypto/secret-box.js';
import { createAuditService } from '../../audit/audit.service.js';
import type { DeleteAccountDependencies, DeleteAccountService } from './delete-account.types.js';
import { createConfirmDeletion } from './use-cases/confirm-deletion.js';
import { createRequestDeletion } from './use-cases/request-deletion.js';

// What the rest of the code imports from here. The pieces live in their own files (`delete-account.constants.ts`,
// `.errors.ts`, `.types.ts`, `.helpers.ts`, `use-cases/`); this file stays the one door and builds the service from them.
export {
  DELETE_ACCOUNT_COOLDOWN_SECONDS,
  DELETE_ACCOUNT_TTL_MINUTES,
} from './delete-account.constants.js';
export {
  AdminAccountNotDeletableError,
  DeleteAccountCooldownError,
  DeleteAccountNotSentError,
  DeletionInProgressError,
  EmailChangeUndoPendingError,
  InvalidDeleteAccountTokenError,
} from './delete-account.errors.js';
export type { DeleteAccountDependencies, DeleteAccountService } from './delete-account.types.js';

/**
 * Builds the account-deletion service from its two use cases. The encryption key is loaded here, at construction, so a
 * missing or malformed key fails when the app is built and not on someone's first deletion.
 */
export const createDeleteAccountService = ({
  env,
  logger,
  mailer,
  twoFactor,
}: DeleteAccountDependencies): DeleteAccountService => {
  const audit = createAuditService(logger);
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);

  /** Always our own web app - never a host taken from the request. */
  const confirmUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/account/delete?token=${encodeURIComponent(token)}`;

  return {
    request: createRequestDeletion({ audit, logger, mailer, twoFactor, confirmUrl }),
    confirm: createConfirmDeletion({ audit, logger, mailer, encryptionKey }),
  };
};
