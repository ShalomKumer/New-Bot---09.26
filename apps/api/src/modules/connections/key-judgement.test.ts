import { describe, expect, it } from 'vitest';
import type { ExchangeKeyInfo } from '../../exchanges/adapter.js';
import { EXCHANGE_UID_MAX_LENGTH } from './connection.model.js';
import { judgeKeyInfo } from './key-judgement.js';

const info = (over: Record<string, unknown> = {}): ExchangeKeyInfo =>
  ({ accountId: '12345', canTrade: true, canWithdraw: false, ...over }) as ExchangeKeyInfo;

describe('judgeKeyInfo: a key the exchange accepts', () => {
  it('is accepted on the testnet with the trimmed account id', () => {
    expect(judgeKeyInfo(info({ accountId: '  12345 ' }), 'testnet')).toEqual({
      kind: 'accepted',
      exchangeUid: '12345',
    });
  });

  it('is accepted on the real market only when the adapter says the key is verified', () => {
    expect(judgeKeyInfo(info({ keyScope: 'verified' }), 'mainnet')).toEqual({
      kind: 'accepted',
      exchangeUid: '12345',
    });
  });
});

describe('judgeKeyInfo: a key that is clearly refused', () => {
  it('refuses a key that can withdraw', () => {
    expect(judgeKeyInfo(info({ canWithdraw: true }), 'testnet')).toEqual({
      kind: 'refused',
      refusal: 'withdrawal_permission',
    });
  });

  it('refuses a key that cannot trade', () => {
    expect(judgeKeyInfo(info({ canTrade: false }), 'testnet')).toEqual({
      kind: 'refused',
      refusal: 'cannot_trade',
    });
  });

  it.each([
    ['too_broad', 'key_too_broad'],
    ['not_ip_restricted', 'key_not_ip_restricted'],
  ])('refuses a real-market key whose scope is %s', (keyScope, refusal) => {
    expect(judgeKeyInfo(info({ keyScope }), 'mainnet')).toEqual({ kind: 'refused', refusal });
  });

  it('reads the withdrawal flag before anything else', () => {
    expect(
      judgeKeyInfo(info({ canWithdraw: true, canTrade: false, accountId: '' }), 'testnet'),
    ).toEqual({
      kind: 'refused',
      refusal: 'withdrawal_permission',
    });
  });
});

describe('judgeKeyInfo: an answer that does not say', () => {
  it.each([undefined, null, 'false', 0])(
    'does not read a withdrawal flag of %s as "cannot withdraw"',
    (flag) => {
      expect(judgeKeyInfo(info({ canWithdraw: flag }), 'testnet')).toEqual({
        kind: 'unreadable',
        what: 'withdrawal',
      });
    },
  );

  it.each([undefined, null, 'true', 1])(
    'does not read a trading flag of %s as a refusal',
    (flag) => {
      expect(judgeKeyInfo(info({ canTrade: flag }), 'testnet')).toEqual({
        kind: 'unreadable',
        what: 'trading',
      });
    },
  );

  it.each([undefined, 'unknown', 'verified-ish', null])(
    'does not accept a real-market key whose scope reads %s',
    (keyScope) => {
      expect(judgeKeyInfo(info({ keyScope }), 'mainnet')).toEqual({
        kind: 'unreadable',
        what: 'scope',
      });
    },
  );

  it('asks nothing of the scope on the testnet, which has none', () => {
    expect(judgeKeyInfo(info({ keyScope: undefined }), 'testnet').kind).toBe('accepted');
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['too long', 'x'.repeat(EXCHANGE_UID_MAX_LENGTH + 1)],
    ['not text', 12345],
    ['missing', undefined],
  ])('does not accept an account id that is %s', (_name, accountId) => {
    expect(judgeKeyInfo(info({ accountId }), 'testnet')).toEqual({
      kind: 'unreadable',
      what: 'uid',
    });
  });
});
