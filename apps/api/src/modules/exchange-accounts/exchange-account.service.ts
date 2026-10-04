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
import { findOneOrThrow } from '../../platform/db/find-or-throw.js';
import { ExchangeAdapterError, type ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { createAuditService } from '../audit/audit.service.js';
import { ConnectionModel } from '../connections/connection.model.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ExchangeAccountModel, type ExchangeAccount } from './exchange-account.model.js';
import type {
  CreateExchangeAccountInput,
  UpdateExchangeAccountInput,
} from './exchange-account.schemas.js';

const NOT_FOUND_MESSAGE = 'Exchange account not found';

/** Matches the model's limit for `exchangeUid`. */
const MAX_EXCHANGE_UID_LENGTH = 64;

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

/** Turns whatever an adapter threw into the right HTTP-facing error, safely. */
const toVerificationError = (error: unknown): AppError => {
  if (error instanceof ExchangeAdapterError && error.reason === 'unreachable') {
    return new ServiceUnavailableError('The exchange could not be reached. Try again shortly.');
  }
  return new ExchangeKeyRejectedError();
};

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
        // Never log the caught error itself: a future adapter's HTTP client
        // can echo the signed request (including the key/secret) on its
        // error object. Log only a safe, static classification.
        logger.warn(
          {
            exchange: input.exchange,
            reason: error instanceof ExchangeAdapterError ? error.reason : 'unknown',
          },
          'Exchange rejected an API key',
        );
        throw toVerificationError(error);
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
      // The id the whole "one sub-account, one bot" rule rests on. An adapter that cannot say
      // whose key this is has not verified anything.
      const reportedId: unknown = keyInfo.accountId;
      const exchangeUid = typeof reportedId === 'string' ? reportedId.trim() : '';
      if (exchangeUid === '' || exchangeUid.length > MAX_EXCHANGE_UID_LENGTH) {
        logger.error(
          { exchange: input.exchange },
          'Exchange adapter returned no usable account id',
        );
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
          exchangeUid,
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
          // Either this user already added it, or someone else holds that sub-account. Both get
          // the same answer, and both are recorded: a key for a sub-account that is already
          // connected elsewhere is worth knowing about.
          audit.record({
            action: 'exchange_account.create',
            outcome: 'failure',
            actorUserId: userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason: 'sub_account_already_connected', exchange: input.exchange },
          });
          throw new ConflictError(
            'This exchange sub-account is already connected',
            'EXCHANGE_ACCOUNT_TAKEN',
          );
        }
        throw error;
      }
    },

    list: (userId) => ExchangeAccountModel.find({ userId }).sort({ createdAt: -1 }),

    get: (id, userId) => findOneOrThrow(ExchangeAccountModel, id, { userId }, NOT_FOUND_MESSAGE),

    async update(id, input, userId, meta) {
      if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
      const account = await ExchangeAccountModel.findOneAndUpdate(
        { _id: id, userId },
        { $set: { label: input.label } },
        { returnDocument: 'after' },
      );
      if (account === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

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
      const account = await findOneOrThrow(ExchangeAccountModel, id, { userId }, NOT_FOUND_MESSAGE);

      const connected = await ConnectionModel.exists({ exchangeAccountId: account._id });
      if (connected !== null) {
        throw new ConflictError(
          'Disconnect this account from its bot before deleting it',
          'EXCHANGE_ACCOUNT_CONNECTED',
        );
      }

      // Narrow race: a connection created between the check above and this
      // delete would be left pointing at a removed account. Accepted for now
      // (self-inflicted by the same user's own two requests, never a
      // cross-user issue) - the signal worker must treat a missing exchange
      // account as a fatal per-connection error regardless, so this cannot
      // cause a wrong trade, only a missed one until the user reconnects.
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
