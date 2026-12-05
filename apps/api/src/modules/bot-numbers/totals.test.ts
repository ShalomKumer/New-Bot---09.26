import { describe, expect, it } from 'vitest';
import type { BotNumbers } from '@app/shared';
import { totalsOf } from './totals.js';
import { NO_TRADES } from './trade-counts.js';

const bot = (overrides: Partial<BotNumbers> = {}): BotNumbers => ({
  network: 'testnet',
  balance: null,
  trades: NO_TRADES,
  results: [],
  openPositions: [],
  beyondRecorded: [],
  commissionsLeftOut: [],
  ordersLeftOut: 0,
  ...overrides,
});

describe('totalsOf', () => {
  it('has no network for a person with no bot', () => {
    expect(totalsOf([])).toEqual({ networks: [] });
  });

  it('adds the results of bots of the same network and the same coin, signed', () => {
    const totals = totalsOf([
      bot({ results: [{ quoteAsset: 'USDT', closedResult: '20.5', closedSells: 2 }] }),
      bot({ results: [{ quoteAsset: 'USDT', closedResult: '-5.25', closedSells: 1 }] }),
    ]);

    expect(totals.networks).toHaveLength(1);
    expect(totals.networks[0]?.bots).toBe(2);
    expect(totals.networks[0]?.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '15.25', closedSells: 3 },
    ]);
  });

  it('never adds the testnet to the real market: each is its own block', () => {
    const totals = totalsOf([
      bot({
        network: 'testnet',
        results: [{ quoteAsset: 'USDT', closedResult: '100', closedSells: 1 }],
      }),
      bot({
        network: 'mainnet',
        results: [{ quoteAsset: 'USDT', closedResult: '-7', closedSells: 1 }],
      }),
    ]);

    expect(totals.networks.map((block) => block.network)).toEqual(['mainnet', 'testnet']);
    expect(totals.networks[0]?.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '-7', closedSells: 1 },
    ]);
    expect(totals.networks[1]?.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '100', closedSells: 1 },
    ]);
  });

  it('never adds a result in one coin to a result in another', () => {
    const totals = totalsOf([
      bot({ results: [{ quoteAsset: 'USDT', closedResult: '10', closedSells: 1 }] }),
      bot({ results: [{ quoteAsset: 'USDC', closedResult: '3', closedSells: 1 }] }),
    ]);

    expect(totals.networks[0]?.results).toEqual([
      { quoteAsset: 'USDC', closedResult: '3', closedSells: 1 },
      { quoteAsset: 'USDT', closedResult: '10', closedSells: 1 },
    ]);
  });

  it('has no result - not zero - for a coin none of whose bots closed a sell', () => {
    const totals = totalsOf([
      bot({ results: [{ quoteAsset: 'USDT', closedResult: null, closedSells: 0 }] }),
    ]);

    expect(totals.networks[0]?.results).toEqual([
      { quoteAsset: 'USDT', closedResult: null, closedSells: 0 },
    ]);
  });

  it('adds the counts, the coin beyond what was recorded and the commissions left out, coin by coin', () => {
    const totals = totalsOf([
      bot({
        trades: { ...NO_TRADES, confirmedBuys: 2, unconfirmed: 1 },
        beyondRecorded: [{ asset: 'ADA', amount: '1.5' }],
        commissionsLeftOut: [{ asset: 'BNB', amount: '0.01' }],
        ordersLeftOut: 1,
      }),
      bot({
        trades: { ...NO_TRADES, confirmedBuys: 1, confirmedSells: 1 },
        beyondRecorded: [
          { asset: 'ADA', amount: '0.5' },
          { asset: 'BTC', amount: '2' },
        ],
        commissionsLeftOut: [{ asset: 'BNB', amount: '0.02' }],
        ordersLeftOut: 2,
      }),
    ]);

    expect(totals.networks[0]).toMatchObject({
      trades: { ...NO_TRADES, confirmedBuys: 3, confirmedSells: 1, unconfirmed: 1 },
      beyondRecorded: [
        { asset: 'ADA', amount: '2' },
        { asset: 'BTC', amount: '2' },
      ],
      commissionsLeftOut: [{ asset: 'BNB', amount: '0.03' }],
      ordersLeftOut: 3,
    });
  });

  it("leaves the open positions out: they are a bot's, not a total", () => {
    const totals = totalsOf([
      bot({
        openPositions: [
          { symbol: 'ADAUSDT', baseAsset: 'ADA', quoteAsset: 'USDT', quantity: '5', cost: '5' },
        ],
      }),
    ]);

    expect(JSON.stringify(totals)).not.toContain('openPositions');
  });

  describe('the balances', () => {
    const reading = (asset: string, free: string, readAt: string): BotNumbers['balance'] => ({
      asset,
      free,
      readAt,
      lastReadFailed: false,
    });

    it('adds the readings of one coin and says how many bots and how old the oldest reading is', () => {
      const totals = totalsOf([
        bot({ balance: reading('USDT', '100.5', '2026-12-05T10:00:00.000Z') }),
        bot({ balance: reading('USDT', '0.25', '2026-12-05T08:00:00.000Z') }),
      ]);

      expect(totals.networks[0]?.balances).toEqual([
        { asset: 'USDT', free: '100.75', bots: 2, oldestReadAt: '2026-12-05T08:00:00.000Z' },
      ]);
      expect(totals.networks[0]?.botsWithoutBalance).toBe(0);
    });

    it('never adds a balance in one coin to a balance in another', () => {
      const totals = totalsOf([
        bot({ balance: reading('USDT', '10', '2026-12-05T10:00:00.000Z') }),
        bot({ balance: reading('USDC', '10', '2026-12-05T10:00:00.000Z') }),
      ]);

      expect(totals.networks[0]?.balances.map((sum) => sum.asset)).toEqual(['USDC', 'USDT']);
    });

    it('counts a bot that was never read apart, and adds nothing for it - not a zero', () => {
      const totals = totalsOf([
        bot({ balance: reading('USDT', '5', '2026-12-05T10:00:00.000Z') }),
        bot(),
      ]);

      expect(totals.networks[0]?.balances).toEqual([
        { asset: 'USDT', free: '5', bots: 1, oldestReadAt: '2026-12-05T10:00:00.000Z' },
      ]);
      expect(totals.networks[0]?.botsWithoutBalance).toBe(1);
    });

    it('has no balance at all when no bot was read, and counts them all as unread', () => {
      const totals = totalsOf([bot(), bot()]);

      expect(totals.networks[0]?.balances).toEqual([]);
      expect(totals.networks[0]?.botsWithoutBalance).toBe(2);
    });

    it('never adds the readings of the testnet to those of the real market', () => {
      const totals = totalsOf([
        bot({ network: 'testnet', balance: reading('USDT', '1000', '2026-12-05T10:00:00.000Z') }),
        bot({ network: 'mainnet', balance: reading('USDT', '7', '2026-12-05T10:00:00.000Z') }),
      ]);

      const byNetwork = Object.fromEntries(
        totals.networks.map((block) => [block.network, block.balances[0]?.free]),
      );
      expect(byNetwork).toEqual({ mainnet: '7', testnet: '1000' });
    });
  });
});
