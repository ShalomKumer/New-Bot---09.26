import { describe, expect, it } from 'vitest';
import { heldBlocker, type HeldOrderBot, type HeldOrderFacts } from './held-blocker.js';

const order: HeldOrderFacts = {
  exchange: 'binance',
  network: 'testnet',
  accountExchangeUid: '42',
};

const bot: HeldOrderBot = {
  status: 'active',
  mode: 'auto',
  account: { isUsable: true, exchange: 'binance', network: 'testnet', exchangeUid: '42' },
};

const blocker = (changes: Partial<Parameters<typeof heldBlocker>[0]> = {}) =>
  heldBlocker({ order, bot, strategyStatus: 'active', ownerActive: true, ...changes });

describe('whether an order that waits for its owner can still be renewed', () => {
  it('can, for an automatic bot on the same account, on, under a strategy that takes signals, of an owner in good standing', () => {
    expect(blocker()).toBeNull();
  });

  it('can, for an approved order while the bot is manual, and not while it is automatic', () => {
    const approved = { ...order, approvedAt: new Date() };
    expect(blocker({ order: approved, bot: { ...bot, mode: 'manual' } })).toBeNull();
    expect(blocker({ order: approved })).toBe('mode_changed');
  });

  it.each([
    ['its bot is gone', { bot: null }, 'connection_gone'],
    ['the bot is paused', { bot: { ...bot, status: 'paused' } }, 'bot_not_active'],
    [
      'the key was rejected',
      { bot: { ...bot, account: { ...bot.account, isUsable: false } } },
      'account_unusable',
    ],
    ['the bot has no mode', { bot: { ...bot, mode: undefined } }, 'mode_changed'],
    ['the strategy is switched off', { strategyStatus: 'inactive' }, 'bot_not_active'],
    ['the strategy is gone', { strategyStatus: undefined }, 'bot_not_active'],
    ['the owner is not in good standing', { ownerActive: false }, 'owner_inactive'],
  ])('cannot when %s', (_name, changes, reason) => {
    expect(blocker(changes)).toBe(reason);
  });

  it.each([
    ['exchange', 'bybit'],
    ['network', 'mainnet'],
    ['exchangeUid', '43'],
  ])('cannot when the bot is on another account (%s)', (field, value) => {
    expect(blocker({ bot: { ...bot, account: { ...bot.account, [field]: value } } })).toBe(
      'account_changed',
    );
  });
});
