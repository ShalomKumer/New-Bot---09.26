import { loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { createAuditService } from '../audit/audit.service.js';
import type { BotService, BotServiceDependencies } from './bot.types.js';
import { createSymbolCheck } from './symbol-check/symbol-check.js';
import { createChangeBotStatus } from './use-cases/change-status.js';
import { createCreateBot } from './use-cases/create.js';
import {
  createGetAdminBot,
  createGetCatalogBot,
  createListAdminBots,
  createListCatalog,
} from './use-cases/read.js';
import { createRemoveBot } from './use-cases/remove.js';
import { createRotateSecret } from './use-cases/rotate-secret.js';
import { createUpdateBot } from './use-cases/update.js';

// What the rest of the code imports from here. The pieces live in their own files (`bot.constants.ts`, `.types.ts`,
// `.helpers.ts`, `use-cases/`); this file stays the one door and builds the service from them.
export { toCatalogBot } from './bot.helpers.js';
export type { BotService, BotServiceDependencies, BotWithSecret, CatalogBot } from './bot.types.js';

/**
 * Builds the strategies service from its use cases. The encryption key is loaded here, at construction, so a missing or
 * malformed key fails when the app is built and not on the first strategy.
 */
export const createBotService = ({
  env,
  logger,
  notifier,
  markets,
}: BotServiceDependencies): BotService => {
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
  const audit = createAuditService(logger);
  const checkSymbol = createSymbolCheck(markets);

  return {
    create: createCreateBot({ audit, encryptionKey, checkSymbol }),
    listAdmin: createListAdminBots(),
    listCatalog: createListCatalog(),
    getAdmin: createGetAdminBot(),
    getCatalog: createGetCatalogBot(),
    update: createUpdateBot({ audit, checkSymbol }),
    changeStatus: createChangeBotStatus({ audit, logger, notifier, checkSymbol }),
    rotateSecret: createRotateSecret({ audit, encryptionKey }),
    remove: createRemoveBot({ audit }),
  };
};
