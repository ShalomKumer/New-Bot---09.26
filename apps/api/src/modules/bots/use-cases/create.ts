import { Types, type HydratedDocument } from 'mongoose';
import { ConflictError } from '../../../platform/http/errors.js';
import { encryptSecret } from '../../../platform/crypto/secret-box.js';
import { isDuplicateKeyError } from '../../../platform/db/mongo-errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { DEFAULT_EXCHANGES } from '../bot.constants.js';
import { definedFieldsOf, generateWebhookSecret, webhookSecretContext } from '../bot.helpers.js';
import { BotModel, type Bot } from '../bot.model.js';
import type { BotService } from '../bot.types.js';
import type { CheckSymbol } from '../symbol-check/symbol-check.js';

export interface CreateBotDependencies {
  readonly audit: AuditService;
  readonly encryptionKey: Buffer;
  readonly checkSymbol: CheckSymbol;
}

/**
 * Creates a strategy as a draft. Its key must be free (checked early, and again by the unique index at the write) and its
 * pair traded by the exchange; the webhook secret is made here, sealed under the strategy's own id and given back exactly once.
 */
export const createCreateBot =
  ({ audit, encryptionKey, checkSymbol }: CreateBotDependencies): BotService['create'] =>
  async (input, adminId, meta) => {
    const existing = await BotModel.exists({ key: input.key });
    if (existing !== null) {
      throw new ConflictError('A bot with this key already exists', 'BOT_KEY_TAKEN');
    }
    // After the key, so that a taken key costs no question to the exchange.
    await checkSymbol(input.symbol, input.supportedExchanges ?? DEFAULT_EXCHANGES);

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
  };
