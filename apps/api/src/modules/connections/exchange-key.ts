import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { AppError, ServiceUnavailableError } from '../../platform/http/errors.js';
import { encryptSecret, type EncryptedSecret } from '../../platform/crypto/secret-box.js';
import {
  ExchangeAdapterError,
  type ExchangeAdapterRegistry,
  type ExchangeCredentials,
} from '../../exchanges/adapter.js';
import { EXCHANGE_UID_MAX_LENGTH } from './connection.model.js';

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

/**
 * The key of a REAL market can do more than trade on the spot market (margin, futures, options, portfolio margin, FIX trading, or a permission
 * that did not exist when this was written): a key the site does not keep, because whoever got hold of it could do more than the bot does.
 */
export class KeyTooBroadError extends AppError {
  constructor() {
    super('This key can do more than trade on the spot market', 422, 'KEY_TOO_BROAD');
  }
}

/** The key of a REAL market is not locked to an address: anyone who got hold of it could use it from anywhere. */
export class KeyNotIpRestrictedError extends AppError {
  constructor() {
    super('This key is not limited to the address of the site', 422, 'KEY_NOT_IP_RESTRICTED');
  }
}

/**
 * Why a key was refused for what the key itself may do, in the words the security log keeps (never the exchange's), or `undefined` when it
 * was refused for anything else. The one list, so that starting a bot, replacing a key and moving a bot record the same reasons.
 */
export const keyRefusalReason = (error: unknown): string | undefined => {
  if (error instanceof WithdrawalPermissionError) return 'withdrawal_permission';
  if (error instanceof KeyTooBroadError) return 'key_too_broad';
  if (error instanceof KeyNotIpRestrictedError) return 'key_not_ip_restricted';
  return undefined;
};

/** Turns whatever an adapter threw into the right HTTP-facing error, safely. */
const toVerificationError = (error: unknown): AppError => {
  if (error instanceof ExchangeAdapterError && error.reason === 'unreachable') {
    return new ServiceUnavailableError('The exchange could not be reached. Try again shortly.');
  }
  return new ExchangeKeyRejectedError();
};

/** What a key that passed every check tells us. */
export interface VerifiedExchangeKey {
  /** The exchange's own id for the account the key belongs to: the sub-account's identity. */
  readonly exchangeUid: string;
}

/** 503 when this deployment has no adapter for the exchange on that network: a half-finished integration is never reachable. */
export const assertExchangeAvailable = ({
  adapters,
  exchange,
  network,
}: {
  adapters: ExchangeAdapterRegistry;
  exchange: ExchangeId;
  network: ExchangeNetwork;
}): void => {
  if (adapters.resolve(exchange, network) === undefined) {
    throw new ServiceUnavailableError(`${exchange} is not available yet`);
  }
};

/**
 * Asks the exchange about a key and refuses it unless it is safe to store: it must be one the
 * exchange accepts, able to trade, unable to withdraw, and the exchange must say whose it is.
 *
 * Every key the site stores passes through here - starting a bot today, replacing a key or moving
 * a bot to another account later - so the withdrawal rule lives in exactly one place.
 */
export const verifyExchangeKey = async ({
  adapters,
  logger,
  exchange,
  network,
  credentials,
}: {
  adapters: ExchangeAdapterRegistry;
  logger: Logger;
  exchange: ExchangeId;
  /** The market the key is for: the adapter of THIS network is the one that is asked, so a key never goes to the other market. */
  network: ExchangeNetwork;
  credentials: ExchangeCredentials;
}): Promise<VerifiedExchangeKey> => {
  assertExchangeAvailable({ adapters, exchange, network });
  const adapter = adapters.resolve(exchange, network);
  if (adapter === undefined) throw new ServiceUnavailableError(`${exchange} is not available yet`);

  let keyInfo: Awaited<ReturnType<typeof adapter.verifyApiKey>>;
  try {
    keyInfo = await adapter.verifyApiKey(credentials);
  } catch (error) {
    // Never log the caught error itself: a future adapter's HTTP client
    // can echo the signed request (including the key/secret) on its
    // error object. Log only a safe, static classification.
    logger.warn(
      { exchange, reason: error instanceof ExchangeAdapterError ? error.reason : 'unknown' },
      'Exchange rejected an API key',
    );
    throw toVerificationError(error);
  }

  // Fail closed: only an adapter that says, in so many words, that the key cannot withdraw gets
  // past this. One that leaves the answer out has not verified the rule.
  const canWithdraw: unknown = keyInfo.canWithdraw;
  if (canWithdraw !== false) throw new WithdrawalPermissionError();
  if (!keyInfo.canTrade) throw new ExchangeKeyRejectedError();

  // A key of a REAL market is held to what the key itself may do, and fails closed: only an adapter that says `verified` has read the key's
  // permissions, and one that left it out has not checked - so the key is not kept. (The testnet has no key permissions to read.)
  if (network === 'mainnet') {
    const scope: unknown = keyInfo.keyScope;
    if (scope === 'too_broad') throw new KeyTooBroadError();
    if (scope === 'not_ip_restricted') throw new KeyNotIpRestrictedError();
    if (scope !== 'verified') throw new ExchangeKeyRejectedError();
  }

  // The id the whole "one sub-account, one bot" rule rests on. An adapter that cannot say
  // whose key this is has not verified anything.
  const reportedId: unknown = keyInfo.accountId;
  const exchangeUid = typeof reportedId === 'string' ? reportedId.trim() : '';
  if (exchangeUid === '' || exchangeUid.length > EXCHANGE_UID_MAX_LENGTH) {
    logger.error({ exchange }, 'Exchange adapter returned no usable account id');
    throw new ExchangeKeyRejectedError();
  }

  return { exchangeUid };
};

type SecretField = 'apiKeyEncrypted' | 'apiSecretEncrypted';

/**
 * What each encrypted value is bound to: the bot that holds it and the field it sits in. A
 * ciphertext copied into another bot, or into the other field, does not decrypt.
 */
export const secretContext = (connectionId: string, field: SecretField): string =>
  `connection:${connectionId}:account.${field}`;

/** Encrypts a verified key and secret for the bot `connectionId`. */
export const encryptCredentials = (
  encryptionKey: Buffer,
  connectionId: string,
  credentials: ExchangeCredentials,
): Record<SecretField, EncryptedSecret> => ({
  apiKeyEncrypted: encryptSecret(
    encryptionKey,
    credentials.apiKey,
    secretContext(connectionId, 'apiKeyEncrypted'),
  ),
  apiSecretEncrypted: encryptSecret(
    encryptionKey,
    credentials.apiSecret,
    secretContext(connectionId, 'apiSecretEncrypted'),
  ),
});
