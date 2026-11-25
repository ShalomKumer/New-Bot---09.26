import { describe, expect, it } from 'vitest';
import {
  createExchangeAdapterRegistry,
  type ExchangeKeyInfo,
  type ExchangeKeyVerifier,
} from '../../exchanges/adapter.js';
import { createTestEnv, createTestLogger } from '../../test/helpers.js';
import {
  ExchangeKeyRejectedError,
  KeyNotIpRestrictedError,
  KeyTooBroadError,
  WithdrawalPermissionError,
  keyRefusalReason,
  verifyExchangeKey,
} from './exchange-key.js';

const logger = createTestLogger(createTestEnv());
const credentials = { apiKey: 'a-valid-looking-key', apiSecret: 'a-valid-looking-secret' };

const adapter = (
  network: 'testnet' | 'mainnet',
  info: Partial<ExchangeKeyInfo>,
  asked: string[] = [],
): ExchangeKeyVerifier => ({
  id: 'binance',
  network,
  verifyApiKey: async () => {
    asked.push(network);
    return { accountId: '1234', canTrade: true, canWithdraw: false, ...info };
  },
});

const verify = (network: 'testnet' | 'mainnet', info: Partial<ExchangeKeyInfo>, asked?: string[]) =>
  verifyExchangeKey({
    adapters: createExchangeAdapterRegistry([adapter(network, info, asked)]),
    logger,
    exchange: 'binance',
    network,
    credentials,
  });

describe('a key of the real market', () => {
  it('is kept only when the adapter says its scope is verified: spot trading, nothing else, locked to an address', async () => {
    await expect(verify('mainnet', { keyScope: 'verified' })).resolves.toEqual({
      exchangeUid: '1234',
    });
  });

  it('is refused when the adapter does not say - an adapter that left the scope out has not checked the key', async () => {
    await expect(verify('mainnet', {})).rejects.toBeInstanceOf(ExchangeKeyRejectedError);
    await expect(
      verify('mainnet', { keyScope: 'anything-else' as unknown as 'verified' }),
    ).rejects.toBeInstanceOf(ExchangeKeyRejectedError);
  });

  it('is refused as too broad, with a code of its own', async () => {
    const error = await verify('mainnet', { keyScope: 'too_broad' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(KeyTooBroadError);
    expect(error).toMatchObject({ statusCode: 422, code: 'KEY_TOO_BROAD' });
  });

  it('is refused when it is not locked to an address, with a code of its own', async () => {
    const error = await verify('mainnet', { keyScope: 'not_ip_restricted' }).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(KeyNotIpRestrictedError);
    expect(error).toMatchObject({ statusCode: 422, code: 'KEY_NOT_IP_RESTRICTED' });
  });

  it('is refused for withdrawing before it is refused for anything else it can do', async () => {
    await expect(
      verify('mainnet', { canWithdraw: true, keyScope: 'too_broad' }),
    ).rejects.toBeInstanceOf(WithdrawalPermissionError);
  });

  it('is refused when it cannot trade, whatever its scope says', async () => {
    await expect(
      verify('mainnet', { canTrade: false, keyScope: 'verified' }),
    ).rejects.toBeInstanceOf(ExchangeKeyRejectedError);
  });

  it('is asked of the adapter of the real market only, and answers 503 when there is none - never the testnet’s', async () => {
    const asked: string[] = [];
    const error = await verifyExchangeKey({
      adapters: createExchangeAdapterRegistry([adapter('testnet', {}, asked)]),
      logger,
      exchange: 'binance',
      network: 'mainnet',
      credentials,
    }).catch((e: unknown) => e);

    expect(error).toMatchObject({ statusCode: 503 });
    expect(asked).toEqual([]);
  });
});

describe('a key of the testnet', () => {
  it('has no permissions to read: it needs no scope, and the rules about withdrawing and trading are the same', async () => {
    await expect(verify('testnet', {})).resolves.toEqual({ exchangeUid: '1234' });
    await expect(verify('testnet', { canWithdraw: true })).rejects.toBeInstanceOf(
      WithdrawalPermissionError,
    );
  });

  it('is asked of the testnet’s adapter even when the real market’s is there too', async () => {
    const asked: string[] = [];
    await verifyExchangeKey({
      adapters: createExchangeAdapterRegistry([
        adapter('testnet', {}, asked),
        adapter('mainnet', { keyScope: 'verified' }, asked),
      ]),
      logger,
      exchange: 'binance',
      network: 'testnet',
      credentials,
    });

    expect(asked).toEqual(['testnet']);
  });
});

describe('the reason a key was refused, as the security log keeps it', () => {
  it('names the three refusals about what the key may do, and nothing else', () => {
    expect(keyRefusalReason(new WithdrawalPermissionError())).toBe('withdrawal_permission');
    expect(keyRefusalReason(new KeyTooBroadError())).toBe('key_too_broad');
    expect(keyRefusalReason(new KeyNotIpRestrictedError())).toBe('key_not_ip_restricted');
    expect(keyRefusalReason(new ExchangeKeyRejectedError())).toBeUndefined();
    expect(keyRefusalReason(new Error('x'))).toBeUndefined();
  });
});
