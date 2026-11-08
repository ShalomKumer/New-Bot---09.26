import type { BotStatus } from '@app/shared';
import { NotFoundError } from '../../../platform/http/errors.js';
import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import { CATALOG_STATUSES, NOT_FOUND_MESSAGE } from '../bot.constants.js';
import { toCatalogBot } from '../bot.helpers.js';
import { BotModel } from '../bot.model.js';
import type { BotService } from '../bot.types.js';

/** Every strategy, newest first - the admin's view. */
export const createListAdminBots = (): BotService['listAdmin'] => () =>
  BotModel.find().sort({ createdAt: -1 });

/** The strategies a user may browse: the active ones only. */
export const createListCatalog = (): BotService['listCatalog'] => async () => {
  const bots = await BotModel.find({ status: { $in: CATALOG_STATUSES } }).sort({
    createdAt: -1,
  });
  return bots.map(toCatalogBot);
};

/** One strategy, whatever its status - the admin's view. */
export const createGetAdminBot = (): BotService['getAdmin'] => (id) =>
  findOneOrThrow(BotModel, id, {}, NOT_FOUND_MESSAGE);

/** One strategy for a user; one that is not in the catalog reads exactly like one that does not exist. */
export const createGetCatalogBot = (): BotService['getCatalog'] => async (id) => {
  const bot = await findOneOrThrow(BotModel, id, {}, NOT_FOUND_MESSAGE);
  if (!CATALOG_STATUSES.includes(bot.status as BotStatus)) {
    throw new NotFoundError(NOT_FOUND_MESSAGE);
  }
  return toCatalogBot(bot);
};
