import type { HydratedDocument } from 'mongoose';
import type { BotStatus, ExchangeId } from '@app/shared';
import { randomUrlSafeToken } from '../../platform/crypto/random-token.js';
import { WEBHOOK_SECRET_BYTES } from './bot.constants.js';
import type { Bot } from './bot.model.js';
import type { UpdateBotInput } from './bot.schemas.js';
import type { CatalogBot } from './bot.types.js';

/** The context a webhook secret is sealed under: bound to its own bot, so it cannot be moved to another. */
export const webhookSecretContext = (botId: string): string => `bot:${botId}:webhookSecret`;

/** A new random webhook secret; the caller seals it and shows it once. */
export const generateWebhookSecret = (): string => randomUrlSafeToken(WEBHOOK_SECRET_BYTES);

/** The part of a strategy a user may see: a closed list of fields (see `CatalogBot`). */
export const toCatalogBot = (bot: HydratedDocument<Bot>): CatalogBot => ({
  id: bot._id.toString(),
  name: bot.name,
  shortDescription: bot.shortDescription ?? undefined,
  description: bot.description ?? undefined,
  imageUrl: bot.imageUrl ?? undefined,
  symbol: bot.symbol,
  timeframe: bot.timeframe,
  supportedExchanges: bot.supportedExchanges as readonly ExchangeId[],
  status: bot.status as BotStatus,
  createdAt: bot.createdAt as Date,
});

/** Builds the `$set` object from only the fields the admin actually sent. */
export const definedFieldsOf = (input: UpdateBotInput): Partial<Bot> => ({
  ...(input.name !== undefined ? { name: input.name } : {}),
  ...(input.shortDescription !== undefined ? { shortDescription: input.shortDescription } : {}),
  ...(input.description !== undefined ? { description: input.description } : {}),
  ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
  ...(input.symbol !== undefined ? { symbol: input.symbol } : {}),
  ...(input.timeframe !== undefined ? { timeframe: input.timeframe } : {}),
  ...(input.supportedExchanges !== undefined
    ? { supportedExchanges: input.supportedExchanges }
    : {}),
});
