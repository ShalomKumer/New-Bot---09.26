import { randomBytes } from 'node:crypto';
import { Types, type HydratedDocument } from 'mongoose';
import { canTransitionBotStatus, type BotStatus, type ExchangeId } from '@app/shared';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { ConflictError, NotFoundError } from '../../platform/http/errors.js';
import { encryptSecret, loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { createAuditService } from '../audit/audit.service.js';
import { BotModel, type Bot } from './bot.model.js';
import type { ChangeBotStatusInput, CreateBotInput, UpdateBotInput } from './bot.schemas.js';
import type { RequestMeta } from '../auth/auth.service.js';

const WEBHOOK_SECRET_BYTES = 32;

const webhookSecretContext = (botId: string): string => `bot:${botId}:webhookSecret`;

const generateWebhookSecret = (): string => randomBytes(WEBHOOK_SECRET_BYTES).toString('base64url');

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

/** Bots a user may browse: never a draft (unfinished) or retired (dead) one. */
const CATALOG_STATUSES: readonly BotStatus[] = ['active', 'paused'];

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

const findByIdOrThrow = async (id: string): Promise<HydratedDocument<Bot>> => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Bot not found');
  const bot = await BotModel.findById(id);
  if (bot === null) throw new NotFoundError('Bot not found');
  return bot;
};

export const createBotService = ({ env, logger }: { env: Env; logger: Logger }): BotService => {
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

      const bot = await BotModel.create({
        _id,
        key: input.key,
        name: input.name,
        symbol: input.symbol,
        timeframe: input.timeframe,
        webhookSecretEncrypted,
        createdBy: new Types.ObjectId(adminId),
        ...(input.shortDescription !== undefined
          ? { shortDescription: input.shortDescription }
          : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.supportedExchanges !== undefined
          ? { supportedExchanges: input.supportedExchanges }
          : {}),
      });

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

    getAdmin: (id) => findByIdOrThrow(id),

    async getCatalog(id) {
      const bot = await findByIdOrThrow(id);
      if (!CATALOG_STATUSES.includes(bot.status as BotStatus)) {
        throw new NotFoundError('Bot not found');
      }
      return toCatalogBot(bot);
    },

    async update(id, input, adminId, meta) {
      const bot = await findByIdOrThrow(id);
      if (bot.status === 'retired') {
        throw new ConflictError('A retired bot can no longer be edited', 'BOT_RETIRED');
      }

      if (input.name !== undefined) bot.name = input.name;
      if (input.shortDescription !== undefined) bot.shortDescription = input.shortDescription;
      if (input.description !== undefined) bot.description = input.description;
      if (input.imageUrl !== undefined) bot.imageUrl = input.imageUrl;
      if (input.symbol !== undefined) bot.symbol = input.symbol;
      if (input.timeframe !== undefined) bot.timeframe = input.timeframe;
      if (input.supportedExchanges !== undefined) {
        bot.supportedExchanges = input.supportedExchanges;
      }
      await bot.save();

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
      const bot = await findByIdOrThrow(id);
      const from = bot.status as BotStatus;
      if (!canTransitionBotStatus(from, input.status)) {
        throw new ConflictError(
          `A bot cannot move from "${from}" to "${input.status}"`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      bot.status = input.status;
      await bot.save();

      audit.record({
        action: 'bot.status_change',
        actorUserId: adminId,
        targetType: 'bot',
        targetId: bot._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { from, to: input.status },
      });

      return bot;
    },

    async rotateSecret(id, adminId, meta) {
      const bot = await findByIdOrThrow(id);

      const webhookSecret = generateWebhookSecret();
      bot.webhookSecretEncrypted = encryptSecret(
        encryptionKey,
        webhookSecret,
        webhookSecretContext(bot._id.toString()),
      );
      await bot.save();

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
      const bot = await findByIdOrThrow(id);
      if (bot.status !== 'draft') {
        throw new ConflictError('Only a draft bot can be deleted', 'BOT_NOT_DRAFT');
      }

      await bot.deleteOne();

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
