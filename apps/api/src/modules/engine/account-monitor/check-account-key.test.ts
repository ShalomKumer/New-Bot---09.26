import { describe, expect, it } from 'vitest';
import type { ExchangeNetwork } from '@app/shared';
import {
  ExchangeAdapterError,
  type ExchangeKeyInfo,
  type ExchangeKeyVerifier,
} from '../../../exchanges/adapter.js';
import { TEST_CREDENTIALS } from '../../../test/engine-fixtures.js';
import { checkAccountKey, type KeyCheck } from './check-account-key.js';

const UID = '1234567890123456789';

const GOOD: ExchangeKeyInfo = { accountId: UID, canTrade: true, canWithdraw: false };

/** A key verifier that answers (or throws) exactly what a test gives it, on the market the test names. */
const check = (
  answer: ExchangeKeyInfo | Error | Record<string, unknown>,
  network: ExchangeNetwork = 'testnet',
): Promise<KeyCheck> => {
  const adapter: ExchangeKeyVerifier = {
    id: 'binance',
    network,
    verifyApiKey: () =>
      answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer as ExchangeKeyInfo),
  };
  return checkAccountKey({ adapter, credentials: TEST_CREDENTIALS, network, exchangeUid: UID });
};

describe('checkAccountKey: what is a refusal', () => {
  it('finds a key that still works, on the account the bot is on, fine', async () => {
    expect(await check(GOOD)).toEqual({ kind: 'fine' });
  });

  it('takes the exchange rejecting the key as a refusal', async () => {
    expect(await check(new ExchangeAdapterError('invalid_credentials'))).toEqual({
      kind: 'refused',
      reason: 'invalid_credentials',
    });
  });

  it.each([
    ['a key that can withdraw', { ...GOOD, canWithdraw: true }, 'withdrawal_permission'],
    ['a key that cannot trade', { ...GOOD, canTrade: false }, 'cannot_trade'],
    ['a key that now names another account', { ...GOOD, accountId: '42' }, 'other_account'],
  ] as const)('takes %s as a refusal', async (_name, answer, reason) => {
    expect(await check(answer)).toEqual({ kind: 'refused', reason });
  });

  it.each([
    ['too_broad', 'key_too_broad'],
    ['not_ip_restricted', 'key_not_ip_restricted'],
  ] as const)('takes a real-market key that is now %s as a refusal', async (keyScope, reason) => {
    expect(await check({ ...GOOD, keyScope }, 'mainnet')).toEqual({ kind: 'refused', reason });
  });

  it('keeps a real-market key of the right scope fine, and asks nothing of the scope on the test market', async () => {
    expect(await check({ ...GOOD, keyScope: 'verified' }, 'mainnet')).toEqual({ kind: 'fine' });
    expect(await check(GOOD, 'testnet')).toEqual({ kind: 'fine' });
  });
});

describe('checkAccountKey: what is never a refusal', () => {
  it('reads an exchange that does not answer as unclear, and passes on how long it asked to be left alone', async () => {
    expect(await check(new ExchangeAdapterError('unreachable', undefined, 90_000))).toEqual({
      kind: 'unclear',
      unreachable: true,
      retryAfterMs: 90_000,
    });
  });

  it.each([
    ['a failure the adapter could not name', new ExchangeAdapterError('unknown')],
    ['a plain error', new Error('ECONNRESET')],
  ])('reads %s as unclear, not as an unreachable exchange', async (_name, error) => {
    expect(await check(error)).toMatchObject({ kind: 'unclear', unreachable: false });
  });

  it.each([
    ['a withdrawal flag that is not a yes or a no', { ...GOOD, canWithdraw: 'no' }],
    ['a trading flag that is not a yes or a no', { ...GOOD, canTrade: undefined }],
    ['an empty account id', { ...GOOD, accountId: '' }],
    ['an account id that is not text', { ...GOOD, accountId: 12345 }],
    ['an account id longer than any exchange has', { ...GOOD, accountId: 'x'.repeat(65) }],
  ])('reads %s as unclear', async (_name, answer) => {
    expect(await check(answer)).toEqual({ kind: 'unclear', unreachable: false });
  });

  it('reads a real-market key whose scope was not read as unclear, never as too broad', async () => {
    expect(await check(GOOD, 'mainnet')).toEqual({ kind: 'unclear', unreachable: false });
  });

  it('puts nothing of the key, the secret or the exchange’s own text in what it answers', async () => {
    const answers = await Promise.all([
      check(
        new ExchangeAdapterError(
          'invalid_credentials',
          `${TEST_CREDENTIALS.apiKey} ${TEST_CREDENTIALS.apiSecret}`,
        ),
      ),
      check(new Error(TEST_CREDENTIALS.apiSecret)),
    ]);

    const text = JSON.stringify(answers);
    expect(text).not.toContain(TEST_CREDENTIALS.apiKey);
    expect(text).not.toContain(TEST_CREDENTIALS.apiSecret);
  });
});
