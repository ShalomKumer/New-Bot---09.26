import { describe, expect, it } from 'vitest';
import { isTradable, type TradableBot } from './proposal-tradable.js';

const proposal = { exchange: 'binance', network: 'testnet', accountExchangeUid: 'uid-1' };
const bot = (account: Partial<TradableBot['account']> = {}): TradableBot => ({
  status: 'active',
  mode: 'manual',
  account: {
    isUsable: true,
    exchange: 'binance',
    network: 'testnet',
    exchangeUid: 'uid-1',
    ...account,
  },
});
const tradable = (candidate: TradableBot) =>
  isTradable({ proposal, bot: candidate, strategyStatus: 'active', ownerActive: true });

describe('isTradable - the account a proposal was made for', () => {
  it('holds for the very account: the exchange, the network and the exchange’s own id', () => {
    expect(tradable(bot())).toBe(true);
  });

  it('does not hold on the same id on the other network: that is another account', () => {
    expect(tradable(bot({ network: 'mainnet' }))).toBe(false);
  });

  it('does not hold on another id or another exchange', () => {
    expect(tradable(bot({ exchangeUid: 'uid-2' }))).toBe(false);
    expect(tradable(bot({ exchange: 'bybit' }))).toBe(false);
  });
});
