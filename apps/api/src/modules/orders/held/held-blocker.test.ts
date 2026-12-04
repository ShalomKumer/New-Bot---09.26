import { describe, expect, it } from 'vitest';
import {
  closingReason,
  heldBlocker,
  type HeldOrderBot,
  type HeldOrderFacts,
} from './held-blocker.js';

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

describe('whether the check of the waiting orders closes one', () => {
  const keyHeld: HeldOrderFacts = { ...order, heldReason: 'key_rejected' };
  const pausedForKey: HeldOrderBot = {
    ...bot,
    status: 'paused',
    pauseReason: 'key_rejected',
    account: { ...bot.account, isUsable: false },
  };
  const closing = (changes: Partial<Parameters<typeof closingReason>[0]> = {}) =>
    closingReason({
      order: keyHeld,
      bot: pausedForKey,
      strategyStatus: 'active',
      ownerActive: true,
      ...changes,
    });

  it('agrees with the renewal for every order that is not held for a key', () => {
    expect(closingReason({ order, bot, strategyStatus: 'active', ownerActive: true })).toBeNull();
    expect(
      closingReason({
        order: { ...order, heldReason: 'too_old' },
        bot: pausedForKey,
        strategyStatus: 'active',
        ownerActive: true,
      }),
    ).toBe(heldBlocker({ order, bot: pausedForKey, strategyStatus: 'active', ownerActive: true }));
  });

  it('keeps an order held for the key while its bot is paused for that key, usable account or not', () => {
    expect(closing()).toBeNull();
    expect(
      closing({ bot: { ...pausedForKey, account: { ...bot.account, isUsable: true } } }),
    ).toBeNull();
  });

  it('never keeps it when the bot is paused for another reason, or is not the paused one', () => {
    expect(closing({ bot: { ...pausedForKey, pauseReason: 'strategy_deactivated' } })).toBe(
      'bot_not_active',
    );
    expect(closing({ bot: { ...pausedForKey, pauseReason: undefined } })).toBe('bot_not_active');
    expect(closing({ bot: { ...pausedForKey, status: 'disabled' } })).toBe('bot_not_active');
  });

  it('waives only the stop and the unusable account: the account, the mode, the strategy and the owner still close it', () => {
    expect(
      closing({
        bot: { ...pausedForKey, account: { ...pausedForKey.account, exchangeUid: '43' } },
      }),
    ).toBe('account_changed');
    expect(closing({ bot: { ...pausedForKey, mode: 'manual' } })).toBe('mode_changed');
    expect(closing({ strategyStatus: 'inactive' })).toBe('bot_not_active');
    expect(closing({ ownerActive: false })).toBe('owner_inactive');
    expect(closing({ bot: null })).toBe('connection_gone');
  });

  it('leaves the renewal alone: an order held for the key cannot be renewed while its bot is paused', () => {
    expect(
      heldBlocker({
        order: keyHeld,
        bot: pausedForKey,
        strategyStatus: 'active',
        ownerActive: true,
      }),
    ).toBe('bot_not_active');
    expect(
      heldBlocker({
        order: keyHeld,
        bot: { ...pausedForKey, account: { ...bot.account, isUsable: true } },
        strategyStatus: 'active',
        ownerActive: true,
      }),
    ).toBe('bot_not_active');
  });
});
