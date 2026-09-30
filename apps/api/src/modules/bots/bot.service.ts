import { Types, type HydratedDocument } from 'mongoose';
import { canTransitionBotStatus, type BotStatus, type ExchangeId } from '@app/shared';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { ConflictError, NotFoundError } from '../../platform/http/errors.js';
import { encryptSecret, loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { randomUrlSafeToken } from '../../platform/crypto/random-token.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import { findOneOrThrow } from '../../platform/db/find-or-throw.js';
import { createAuditService } from '../audit/audit.service.js';
import { pauseActiveConnectionsOfBot } from '../connections/connection-pause.js';
import type { BotNotifier } from './bot-notifier.js';
import { BotModel, type Bot } from './bot.model.js';
import type { ChangeBotStatusInput, CreateBotInput, UpdateBotInput } from './bot.schemas.js';
import type { RequestMeta } from '../auth/auth.service.js';

const WEBHOOK_SECRET_BYTES = 32;
const NOT_FOUND_MESSAGE = 'Bot not found';

const webhookSecretContext = (botId: string): string => `bot:${botId}:webhookSecret`;

const generateWebhookSecret = (): string => randomUrlSafeToken(WEBHOOK_SECRET_BYTES);

/** The catalog is the only view a regular (signed-in, non-admin) user gets. */
export interface CatalogBot {
  readonly id: string;
  readonly name: string;
  readonly shortDescription: string | undefined;
  readonly description: string | undefined;
  readonly imageUrl: string | undefined;
  readonly symbol: string;
  readonly timeframe: string;
  readonly supportedExchanges: readonly ExchangeId[];
  readonly status: BotStatus;
  readonly createdAt: Date;
}

/**
 * Bots a user may browse: only an active one. A draft is unfinished, a paused or
 * retired one is switched off - users who already run it learn that from their
 * own connection (see `ConnectionBotSummary`), not from the catalog.
 */
const CATALOG_STATUSES: readonly BotStatus[] = ['active'];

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

export interface BotWithSecret {
  readonly bot: HydratedDocument<Bot>;
  /** Shown to the admin exactly once - it is never recoverable after this response. */
  readonly webhookSecret: string;
}

export interface BotService {
  create(input: CreateBotInput, adminId: string, meta: RequestMeta): Promise<BotWithSecret>;
  listAdmin(): Promise<HydratedDocument<Bot>[]>;
  listCatalog(): Promise<CatalogBot[]>;
  getAdmin(id: string): Promise<HydratedDocument<Bot>>;
  getCatalog(id: string): Promise<CatalogBot>;
  update(
    id: string,
    input: UpdateBotInput,
    adminId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<Bot>>;
  changeStatus(
    id: string,
    input: ChangeBotStatusInput,
    adminId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<Bot>>;
  rotateSecret(id: string, adminId: string, meta: RequestMeta): Promise<BotWithSecret>;
  remove(id: string, adminId: string, meta: RequestMeta): Promise<void>;
}

/** Builds the `$set` object from only the fields the admin actually sent. */
const definedFieldsOf = (input: UpdateBotInput): Partial<Bot> => ({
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

export interface BotServiceDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly notifier: BotNotifier;
}

export const createBotService = ({ env, logger, notifier }: BotServiceDependencies): BotService => {
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
  const audit = createAuditService(logger);

  return {
    async create(input, adminId, meta) {
      const existing = await BotModel.exists({ key: input.key });
      if (existing !== null) {
        throw new ConflictError('A bot with this key already exists', 'BOT_KEY_TAKEN');
      }

      const _id = new Types.ObjectId();
      const webhookSecret = generateWebhookSecret();
      const webhookSecretEncrypted = encryptSecret(
        encryptionKey,
        webhookSecret,
        webhookSecretContext(_id.toString()),
      );

      let bot: HydratedDocument<Bot>;
      try {
        bot = await BotModel.create({
          _id,
          key: input.key,
          name: input.name,
          symbol: input.symbol,
          timeframe: input.timeframe,
          webhookSecretEncrypted,
          createdBy: new Types.ObjectId(adminId),
          ...definedFieldsOf(input),
        });
      } catch (error) {
        // Two admins racing to create the same key: the exists() check above
        // caught the common case, this catches the rare one it can't.
        if (isDuplicateKeyError(error)) {
          throw new ConflictError('A bot with this key already exists', 'BOT_KEY_TAKEN');
        }
        throw error;
      }

      audit.record({
        action: 'bot.create',
        actorUserId: adminId,
        targetType: 'bot',
        targetId: bot._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { key: bot.key },
      });

      return { bot, webhookSecret };
    },

    listAdmin: () => BotModel.find().sort({ createdAt: -1 }),

    async listCatalog() {
      const bots = await BotModel.find({ status: { $in: CATALOG_STATUSES } }).sort({
        createdAt: -1,
      });
      return bots.map(toCatalogBot);
    },

    getAdmin: (id) => findOneOrThrow(BotModel, id, {}, NOT_FOUND_MESSAGE),

    async getCatalog(id) {
      const bot = await findOneOrThrow(BotModel, id, {}, NOT_FOUND_MESSAGE);
      if (!CATALOG_STATUSES.includes(bot.status as BotStatus)) {
        throw new NotFoundError(NOT_FOUND_MESSAGE);
      }
      return toCatalogBot(bot);
    },

    async update(id, input, adminId, meta) {
      if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);

      const bot = await BotModel.findOneAndUpdate(
        { _id: id, status: { $ne: 'retired' } },
        { $set: definedFieldsOf(input) },
        { returnDocument: 'after' },
      );
      if (bot === null) {
        const stillExists = await BotModel.exists({ _id: id });
        throw stillExists !== null
          ? new ConflictError('A retired bot can no longer be edited', 'BOT_RETIRED')
          : new NotFoundError(NOT_FOUND_MESSAGE);
      }

      audit.record({
        action: 'bot.update',
        actorUserId: adminId,
        targetType: 'bot',
        targetId: bot._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return bot;
    },

    async changeStatus(id, input, adminId, meta) {
      const current = await findOneOrThrow(BotModel, id, {}, NOT_FOUND_MESSAGE);
      const from = current.status as BotStatus;
      if (!canTransitionBotStatus(from, input.status)) {
        throw new ConflictError(
          `A bot cannot move from "${from}" to "${input.status}"`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      // Condition the write on the status we just validated against, so a
      // concurrent change can never be silently overwritten - either this
      // update lands on the state we checked, or it lands on nothing and we
      // say so plainly instead of corrupting whatever the other request set.
      const bot = await BotModel.findOneAndUpdate(
        { _id: id, status: from },
        { $set: { status: input.status } },
        { returnDocument: 'after' },
      );
      if (bot === null) {
        throw new ConflictError(
          "This bot's status just changed - check it and try again",
          'STATUS_CHANGED_CONCURRENTLY',
        );
      }

      audit.record({
        action: 'bot.status_change',
        actorUserId: adminId,
        targetType: 'bot',
        targetId: bot._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { from, to: input.status },
      });

      const botId = bot._id.toString();
      const switchedOff = from === 'active' && input.status !== 'active';
      const switchedBackOn = from === 'paused' && input.status === 'active';

      // The users' bots stop WITH the strategy and do not come back with it: only their owner
      // can turn one on again. Done on the way back too, as a net for any bot a failed first
      // pass left `active` - so nothing is ever running right after a strategy restarts. This
      // is part of the stop, so it is awaited; if it fails the strategy is still off (nothing
      // trades on it), the error is loud, and the pass on the way back repairs it.
      if (switchedOff || switchedBackOn) {
        try {
          const stopped = await pauseActiveConnectionsOfBot(botId);
          if (stopped > 0) {
            audit.record({
              action: 'bot.connections_paused',
              actorUserId: adminId,
              targetType: 'bot',
              targetId: botId,
              ip: meta.ip,
              userAgent: meta.userAgent,
              metadata: {
                count: stopped,
                cause: switchedOff ? 'switched_off' : 'switched_back_on',
              },
            });
          }
        } catch (error) {
          logger.error({ err: error, botId }, 'Could not pause the bots of a switched strategy');
        }
      }

      // Then tell the users. Not awaited - the change is already saved, and a slow or broken
      // mailer must neither delay nor fail the admin's emergency stop.
      const notice = switchedOff
        ? notifier.strategyDeactivated({ id: botId, name: bot.name })
        : switchedBackOn
          ? notifier.strategyReactivated({ id: botId, name: bot.name })
          : null;
      notice?.catch((error: unknown) => {
        logger.error({ err: error, botId }, 'Strategy notice failed');
      });

      return bot;
    },

    async rotateSecret(id, adminId, meta) {
      if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
      // Normalized (lowercase, canonical) form - must match what `bot._id.toString()`
      // produces, since that is what a future decrypt will use as the AAD context.
      const normalizedId = new Types.ObjectId(id).toString();

      const webhookSecret = generateWebhookSecret();
      const bot = await BotModel.findOneAndUpdate(
        { _id: id },
        {
          $set: {
            webhookSecretEncrypted: encryptSecret(
              encryptionKey,
              webhookSecret,
              webhookSecretContext(normalizedId),
            ),
          },
        },
        { returnDocument: 'after' },
      );
      if (bot === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

      audit.record({
        action: 'bot.rotate_secret',
        actorUserId: adminId,
        targetType: 'bot',
        targetId: bot._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return { bot, webhookSecret };
    },

    async remove(id, adminId, meta) {
      if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);

      const bot = await BotModel.findOneAndDelete({ _id: id, status: 'draft' });
      if (bot === null) {
        const stillExists = await BotModel.exists({ _id: id });
        throw stillExists !== null
          ? new ConflictError('Only a draft bot can be deleted', 'BOT_NOT_DRAFT')
          : new NotFoundError(NOT_FOUND_MESSAGE);
      }

      audit.record({
        action: 'bot.delete',
        actorUserId: adminId,
        targetType: 'bot',
        targetId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    },
  };
};
