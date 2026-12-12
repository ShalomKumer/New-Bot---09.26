import { describe, expect, it } from 'vitest';
import { sampleConnection, sampleConnectionAccount } from '../../../test/fakeBotsClient.js';
import { sampleBotNumbers, sampleNetworkTotals } from '../../../test/fakeBotNumbersClient.js';
import {
  balanceShares,
  isRealMoney,
  numbersById,
  openPositionSums,
  realBotsOf,
  realTotalsOf,
} from './homeMoney.js';

const real = (id: string, overrides: Parameters<typeof sampleConnection>[0] = {}) =>
  sampleConnection({
    id,
    account: sampleConnectionAccount({ network: 'mainnet', label: `חשבון ${id}` }),
    ...overrides,
  });
const play = (id: string) => sampleConnection({ id });

const read = (free: string, asset = 'USDT') => ({
  asset,
  free,
  readAt: '2026-12-10T10:00:00.000Z',
  lastReadFailed: false,
});

describe('the real money of the home', () => {
  it('keeps only the bots on the real exchange, in their order', () => {
    const bots = realBotsOf([real('a'), play('b'), real('c')]);

    expect(bots.map((bot) => bot.id)).toEqual(['a', 'c']);
    expect(isRealMoney(play('x'))).toBe(false);
    expect(realBotsOf([play('b')])).toEqual([]);
  });

  it('takes the block of the real exchange out of the totals, and none when there is none', () => {
    const mainnet = sampleNetworkTotals({ network: 'mainnet', bots: 2 });
    const testnet = sampleNetworkTotals({ network: 'testnet' });

    expect(realTotalsOf({ networks: [testnet, mainnet] })).toBe(mainnet);
    expect(realTotalsOf({ networks: [testnet] })).toBeNull();
    expect(realTotalsOf({ networks: [] })).toBeNull();
  });
});

describe('openPositionSums', () => {
  const position = (quoteAsset: string, cost: string) => ({
    symbol: `BTC${quoteAsset}`,
    baseAsset: 'BTC',
    quoteAsset,
    quantity: '0.1',
    cost,
  });

  it('adds the costs exactly, per coin, over the real bots only', () => {
    const entries = [
      {
        connectionId: 'a',
        numbers: sampleBotNumbers({ openPositions: [position('USDT', '412.80')] }),
      },
      {
        connectionId: 'b',
        numbers: sampleBotNumbers({ openPositions: [position('USDT', '140.1')] }),
      },
      { connectionId: 'c', numbers: sampleBotNumbers({ openPositions: [position('USDC', '10')] }) },
      {
        connectionId: 'play',
        numbers: sampleBotNumbers({ openPositions: [position('USDT', '9999')] }),
      },
    ];

    expect(openPositionSums(entries, new Set(['a', 'b', 'c']))).toEqual([
      { asset: 'USDT', cost: '552.90', positions: 2 },
      { asset: 'USDC', cost: '10', positions: 1 },
    ]);
  });

  it('is empty when no real bot holds a coin, and leaves a coin out whose figure is not a decimal', () => {
    expect(openPositionSums([], new Set(['a']))).toEqual([]);
    const broken = [
      {
        connectionId: 'a',
        numbers: sampleBotNumbers({ openPositions: [position('USDT', 'oops')] }),
      },
    ];
    expect(openPositionSums(broken, new Set(['a']))).toEqual([]);
  });
});

describe('balanceShares', () => {
  const numbers = (pairs: readonly [string, string | null, string?][]) =>
    numbersById(
      pairs.map(([id, free, asset]) => ({
        connectionId: id,
        numbers: sampleBotNumbers({ balance: free === null ? null : read(free, asset) }),
      })),
    );

  it('divides the balance between two bots or more, in tenths of a percent that always add up to 100', () => {
    const bots = [real('a'), real('b'), real('c')];
    const shares = balanceShares(
      bots,
      numbers([
        ['a', '512.40'],
        ['b', '240.00'],
        ['c', '300.00'],
      ]),
    );

    expect(shares?.map((share) => share.permille)).toEqual([487, 228, 285]);
    expect(shares?.reduce((sum, share) => sum + share.permille, 0)).toBe(1000);
  });

  it('adds up to 1000 even when thirds do not divide', () => {
    const bots = [real('a'), real('b'), real('c')];
    const shares = balanceShares(
      bots,
      numbers([
        ['a', '1'],
        ['b', '1'],
        ['c', '1'],
      ]),
    );

    expect(shares?.reduce((sum, share) => sum + share.permille, 0)).toBe(1000);
    expect(shares?.map((share) => share.permille).sort()).toEqual([333, 333, 334]);
  });

  // The owner, 2026-12-11: "data from one bot too". One bot is the whole ring.
  it('gives the only bot of the person the whole ring: 100%', () => {
    const shares = balanceShares([real('a')], numbers([['a', '50']]));

    expect(shares).toHaveLength(1);
    expect(shares?.[0]).toMatchObject({
      connectionId: 'a',
      asset: 'USDT',
      free: '50',
      permille: 1000,
    });
  });

  it('says nothing for one bot whose balance was never read, or that holds nothing', () => {
    expect(balanceShares([real('a')], numbers([['a', null]]))).toBeNull();
    expect(balanceShares([real('a')], numbers([['a', '0']]))).toBeNull();
    expect(balanceShares([], numbers([]))).toBeNull();
  });

  it('leaves out a bot whose balance was never read, and says nothing when only one of several bots was read: "100%" would claim a whole that is not known', () => {
    const bots = [real('a'), real('b')];

    expect(
      balanceShares(
        bots,
        numbers([
          ['a', '50'],
          ['b', null],
        ]),
      ),
    ).toBeNull();
    expect(
      balanceShares(
        [...bots, real('c')],
        numbers([
          ['a', '50'],
          ['b', null],
          ['c', '50'],
        ]),
      )?.map((s) => s.connectionId),
    ).toEqual(['a', 'c']);
  });

  it('says nothing for different coins: they are never added', () => {
    const bots = [real('a'), real('b')];

    expect(
      balanceShares(
        bots,
        numbers([
          ['a', '50', 'USDT'],
          ['b', '50', 'USDC'],
        ]),
      ),
    ).toBeNull();
  });

  it('says nothing when there is no money at all or a figure is not a number', () => {
    const bots = [real('a'), real('b')];

    expect(
      balanceShares(
        bots,
        numbers([
          ['a', '0'],
          ['b', '0.00'],
        ]),
      ),
    ).toBeNull();
    expect(
      balanceShares(
        bots,
        numbers([
          ['a', 'x'],
          ['b', '5'],
        ]),
      ),
    ).toBeNull();
  });

  it('names each bot by its strategy and its sub-account, and the coin', () => {
    const bots = [real('a'), real('b')];
    const shares = balanceShares(
      bots,
      numbers([
        ['a', '60'],
        ['b', '40'],
      ]),
    );

    expect(shares?.[0]).toMatchObject({
      connectionId: 'a',
      label: 'חשבון a',
      asset: 'USDT',
      free: '60',
    });
    expect(shares?.[0]?.name).toBe('BTC 1D · אסטרטגיה 1');
  });
});
