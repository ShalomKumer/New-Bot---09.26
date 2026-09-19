import { Types, type HydratedDocument } from 'mongoose';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import {
  AppError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../platform/http/errors.js';
import { encryptSecret, loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import type { ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { createAuditService } from '../audit/audit.service.js';
import { ConnectionModel } from '../connections/connection.model.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ExchangeAccountModel, type ExchangeAccount } from './exchange-account.model.js';
import type {
  CreateExchangeAccountInput,
  UpdateExchangeAccountInput,
} from './exchange-account.schemas.js';

const secretContext = (accountId: string, field: string): string =>
  `exchange-account:${accountId}:${field}`;

export class ExchangeKeyRejectedError extends AppError {
  constructor() {
    // Deliberately generic: the exchange's own error text is never shown to
    // the caller - it could describe internals we don't want to expose.
    super('The exchange rejected this API key', 422, 'EXCHANGE_KEY_REJECTED');
  }
}

export class WithdrawalPermissionError extends AppError {
  constructor() {
    super(
      'This key has withdrawal permission enabled. Create a trade-only key and try again.',
      422,
      'WITHDRAWAL_PERMISSION_DETECTED',
    );
  }
}

export interface ExchangeAccountService {
  create(
    input: CreateExchangeAccountInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<ExchangeAccount>>;
  list(userId: string): Promise<HydratedDocument<ExchangeAccount>[]>;
  get(id: string, userId: string): Promise<HydratedDocument<ExchangeAccount>>;
  update(
    id: string,
    input: UpdateExchangeAccountInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<ExchangeAccount>>;
  remove(id: string, userId: string, meta: RequestMeta): Promise<void>;
}

const findOwnedOrThrow = async (
  id: string,
  userId: string,
): Promise<HydratedDocument<ExchangeAccount>> => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Exchange account not found');
  const account = await ExchangeAccountModel.findOne({ _id: id, userId });
  if (account === null) throw new NotFoundError('Exchange account not found');
  return account;
};

export const createExchangeAccountService = ({
  env,
  logger,
  adapters,
}: {
  env: Env;
  logger: Logger;
  adapters: ExchangeAdapterRegistry;
}): ExchangeAccountService => {
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
  const audit = createAuditService(logger);

  return {
    async create(input, userId, meta) {
      const adapter = adapters.resolve(input.exchange);
      if (adapter === undefined) {
        throw new ServiceUnavailableError(`${input.exchange} is not available yet`);
      }

      let keyInfo: Awaited<ReturnType<typeof adapter.verifyApiKey>>;
      try {
        keyInfo = await adapter.verifyApiKey({ apiKey: input.apiKey, apiSecret: input.apiSecret });
      } catch (error) {
        logger.warn({ err: error, exchange: input.exchange }, 'Exchange rejected an API key');
        throw new ExchangeKeyRejectedError();
      }

      if (keyInfo.canWithdraw) {
        audit.record({
          action: 'exchange_account.create',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'withdrawal_permission', exchange: input.exchange },
        });
        throw new WithdrawalPermissionError();
      }
      if (!keyInfo.canTrade) {
        throw new ExchangeKeyRejectedError();
      }

      const _id = new Types.ObjectId();
      try {
        const account = await ExchangeAccountModel.create({
          _id,
          userId: new Types.ObjectId(userId),
          exchange: input.exchange,
          label: input.label,
          subAccountRef: input.subAccountRef,
          apiKeyEncrypted: encryptSecret(
            encryptionKey,
            input.apiKey,
            secretContext(_id.toString(), 'apiKeyEncrypted'),
          ),
          apiSecretEncrypted: encryptSecret(
            encryptionKey,
            input.apiSecret,
            secretContext(_id.toString(), 'apiSecretEncrypted'),
          ),
          permissions: { canTrade: keyInfo.canTrade, canWithdraw: false, verifiedAt: new Date() },
        });

        audit.record({
          action: 'exchange_account.create',
          actorUserId: userId,
          targetType: 'exchange_account',
          targetId: account._id.toString(),
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { exchange: input.exchange },
        });

        return account;
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new ConflictError(
            'This exchange sub-account is already connected',
            'EXCHANGE_ACCOUNT_TAKEN',
          );
        }
        throw error;
      }
    },

    list: (userId) => ExchangeAccountModel.find({ userId }).sort({ createdAt: -1 }),

    get: (id, userId) => findOwnedOrThrow(id, userId),

    async update(id, input, userId, meta) {
      const account = await findOwnedOrThrow(id, userId);
      account.label = input.label;
      await account.save();

      audit.record({
        action: 'exchange_account.update',
        actorUserId: userId,
        targetType: 'exchange_account',
        targetId: account._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return account;
    },

    async remove(id, userId, meta) {
      const account = await findOwnedOrThrow(id, userId);

      const connected = await ConnectionModel.exists({ exchangeAccountId: account._id });
      if (connected !== null) {
        throw new ConflictError(
          'Disconnect this account from its bot before deleting it',
          'EXCHANGE_ACCOUNT_CONNECTED',
        );
      }

      await account.deleteOne();

      audit.record({
        action: 'exchange_account.delete',
        actorUserId: userId,
        targetType: 'exchange_account',
        targetId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    },
  };
};
