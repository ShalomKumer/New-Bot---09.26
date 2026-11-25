import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import type { ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { createAuditService } from '../audit/audit.service.js';
import type { TwoFactorService } from '../auth/two-factor/two-factor.service.js';
import { createLegalService } from '../legal/legal.service.js';
import { createFailureRecorder } from './connection.helpers.js';
import { createAccountTagger } from './connection.tag.js';
import { createRealMoneyAccess } from './network/real-money-access.js';
import { createRealMoneyGate } from './network/real-money-gate.js';
import type { ConnectionService } from './connection.types.js';
import { createChangeMode } from './use-cases/change-mode.js';
import { createChangeStatus } from './use-cases/change-status.js';
import { createCheckAccount } from './use-cases/check-account.js';
import { createCreateConnection } from './use-cases/create.js';
import { createGetConnection, createListConnections } from './use-cases/read.js';
import { createRemoveConnection } from './use-cases/remove.js';
import { createReplaceKey } from './use-cases/replace-key.js';
import { createSwitchAccount } from './use-cases/switch-account.js';
import { createVerifyNewAccount } from './use-cases/verify-new-account.js';

// What the rest of the code imports from here. The pieces live in their own files (`connection.constants.ts`,
// `.errors.ts`, `.types.ts`, `.helpers.ts`, `use-cases/`); this file stays the one door and builds the service from them.
// `connections` and `bots` read each other's models on purpose: a bot's view names its strategy and a start checks that it is
// active, and a strategy switched off pauses its bots (`connection-pause.ts`, called from `bots/use-cases/change-status.ts`).
export {
  BotNotActiveError,
  ExchangeAccountMismatchError,
  ExchangeAccountNotUsableError,
  ExchangeNotSupportedByBotError,
  SameExchangeAccountError,
  SignalInProgressError,
} from './connection.errors.js';
export { createAccountTagger, type AccountTagger } from './connection.tag.js';
export type {
  ConnectionAccountSummary,
  ConnectionBotSummary,
  ConnectionService,
  ConnectionView,
} from './connection.types.js';

/**
 * Builds the service of a user's bots from its use cases. The encryption key is loaded here, at construction, so a
 * missing or malformed key fails when the app is built and not on someone's first bot.
 */
export const createConnectionService = ({
  env,
  logger,
  adapters,
  twoFactor,
}: {
  env: Env;
  logger: Logger;
  adapters: ExchangeAdapterRegistry;
  /** The one two-factor service of the app: a mode change to automatic asks for the code through it, on the same code lock. */
  twoFactor: TwoFactorService;
}): ConnectionService => {
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
  const audit = createAuditService(logger);
  const legal = createLegalService({ logger });
  const failureRecorder = createFailureRecorder(audit);
  // The tag of an account is an HMAC under a key of the site: nothing of the exchange's own id can be read back out of it.
  const tagOf = createAccountTagger(encryptionKey);
  // The one check that both "can this key be the new account" and the move go through, so they cannot disagree.
  const verifyNewAccount = createVerifyNewAccount({ adapters, logger });
  // Who may use the real exchange: the one account the server names, with the password and a code (docs/engine.md, 2026-11-25).
  const realMoney = createRealMoneyAccess({
    gate: createRealMoneyGate({ ownerId: env.REAL_MONEY_OWNER_ID }),
    twoFactor,
  });

  return {
    create: createCreateConnection({
      adapters,
      logger,
      audit,
      legal,
      encryptionKey,
      realMoney,
      tagOf,
    }),
    list: createListConnections(tagOf),
    get: createGetConnection(tagOf),
    replaceKey: createReplaceKey({
      adapters,
      logger,
      audit,
      encryptionKey,
      failureRecorder,
      realMoney,
      tagOf,
    }),
    checkAccount: createCheckAccount({ verifyNewAccount, failureRecorder, realMoney }),
    switchAccount: createSwitchAccount({
      audit,
      encryptionKey,
      verifyNewAccount,
      failureRecorder,
      realMoney,
      tagOf,
    }),
    changeStatus: createChangeStatus({ audit, realMoney, tagOf }),
    changeMode: createChangeMode({ audit, twoFactor, tagOf }),
    remove: createRemoveConnection({ audit }),
  };
};
