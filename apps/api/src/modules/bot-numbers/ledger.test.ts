import { describe, expect, it } from 'vitest';
import { createLedger, type Ledger, type LedgerOrder } from './ledger.js';

const TESTNET = { network: 'testnet', accountExchangeUid: 'uid-a' } as const;

/** One confirmed order of the bot on the testnet, sub-account A, ADAUSDT; whatever differs is named. */
const order = (overrides: Partial<LedgerOrder> & Pick<LedgerOrder, 'side'>): LedgerOrder => ({
  status: 'filled',
  network: 'testnet',
  accountExchangeUid: 'uid-a',
  symbol: 'ADAUSDT',
  baseAsset: 'ADA',
  quoteAsset: 'USDT',
  executedQuantity: '0',
  executedQuoteQuantity: '0',
  commissions: [],
  ...overrides,
});

/** A buy of `quantity` coins for `quote` dollars. */
const buy = (quantity: string, quote: string, rest: Partial<LedgerOrder> = {}): LedgerOrder =>
  order({ side: 'buy', executedQuantity: quantity, executedQuoteQuantity: quote, ...rest });

/** A sell of `quantity` coins that brought `quote` dollars. */
const sell = (quantity: string, quote: string, rest: Partial<LedgerOrder> = {}): LedgerOrder =>
  order({ side: 'sell', executedQuantity: quantity, executedQuoteQuantity: quote, ...rest });

const ledgerOf = (...orders: LedgerOrder[]): Ledger => {
  const ledger = createLedger();
  for (const each of orders) ledger.add(each);
  return ledger;
};

describe('an empty ledger', () => {
  it('has no result, no position and nothing left out - "not yet", never zero', () => {
    expect(createLedger().summary(TESTNET)).toEqual({
      results: [],
      openPositions: [],
      beyondRecorded: [],
      commissionsLeftOut: [],
      ordersLeftOut: 0,
    });
  });
});

describe('a buy', () => {
  it('opens a position with what it delivered and what it cost, and makes no result', () => {
    const summary = ledgerOf(buy('100', '100')).summary(TESTNET);

    expect(summary.results).toEqual([]);
    expect(summary.openPositions).toEqual([
      { symbol: 'ADAUSDT', baseAsset: 'ADA', quoteAsset: 'USDT', quantity: '100', cost: '100' },
    ]);
  });

  it('delivers less when the commission is taken in the coin bought', () => {
    const summary = ledgerOf(
      buy('100', '100', { commissions: [{ asset: 'ADA', amount: '0.1' }] }),
    ).summary(TESTNET);

    expect(summary.openPositions[0]).toMatchObject({ quantity: '99.9', cost: '100' });
  });

  it('costs more when the commission is taken in the coin paid with', () => {
    const summary = ledgerOf(
      buy('100', '100', { commissions: [{ asset: 'USDT', amount: '0.1' }] }),
    ).summary(TESTNET);

    expect(summary.openPositions[0]).toMatchObject({ quantity: '100', cost: '100.1' });
  });

  it('adds a second buy to the same position as two running totals', () => {
    const summary = ledgerOf(buy('10', '10'), buy('10', '30')).summary(TESTNET);

    expect(summary.openPositions[0]).toMatchObject({ quantity: '20', cost: '40' });
  });
});

describe('a sell in full', () => {
  it('closes the position and gives the result: what it brought over what the coin cost', () => {
    const summary = ledgerOf(buy('100', '100'), sell('100', '120')).summary(TESTNET);

    expect(summary.results).toEqual([{ quoteAsset: 'USDT', closedResult: '20', closedSells: 1 }]);
    expect(summary.openPositions).toEqual([]);
    expect(summary.beyondRecorded).toEqual([]);
  });

  it('writes a loss as a negative amount', () => {
    const summary = ledgerOf(buy('100', '100'), sell('100', '87.5')).summary(TESTNET);

    expect(summary.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '-12.5', closedSells: 1 },
    ]);
  });

  it('is exactly zero, as a result, when the sell brought what the coin cost', () => {
    const summary = ledgerOf(buy('100', '100'), sell('100', '100')).summary(TESTNET);

    expect(summary.results).toEqual([{ quoteAsset: 'USDT', closedResult: '0', closedSells: 1 }]);
  });

  it('counts the commissions: the coin taken by the buy, and the dollars taken by the sell', () => {
    const summary = ledgerOf(
      buy('100', '100', { commissions: [{ asset: 'ADA', amount: '0.1' }] }),
      sell('99.9', '120', { commissions: [{ asset: 'USDT', amount: '0.12' }] }),
    ).summary(TESTNET);

    expect(summary.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '19.88', closedSells: 1 },
    ]);
    expect(summary.openPositions).toEqual([]);
  });

  it('counts a commission taken in the coin sold as coin that left the account too', () => {
    const summary = ledgerOf(
      buy('100', '100'),
      sell('99.9', '120', { commissions: [{ asset: 'ADA', amount: '0.1' }] }),
    ).summary(TESTNET);

    expect(summary.results[0]?.closedResult).toBe('20');
    expect(summary.beyondRecorded).toEqual([]);
  });

  it('adds up the sums exactly, not as floats', () => {
    const summary = ledgerOf(
      buy('1', '0.1'),
      sell('1', '0.3'),
      buy('1', '0.1'),
      sell('1', '0.3'),
    ).summary(TESTNET);

    expect(summary.results[0]?.closedResult).toBe('0.4');
    expect(summary.results[0]?.closedSells).toBe(2);
  });
});

describe('a sell the exchange closed part way', () => {
  it("takes its part of the cost, and leaves the rest of the position as the bot's", () => {
    const summary = ledgerOf(
      buy('10', '100'),
      sell('4', '60', { status: 'partially_filled' }),
    ).summary(TESTNET);

    expect(summary.results).toEqual([{ quoteAsset: 'USDT', closedResult: '20', closedSells: 1 }]);
    expect(summary.openPositions[0]).toMatchObject({ quantity: '6', cost: '60' });
  });

  it('cuts the share of the cost down ONCE, at the widest scale, so the result is off by less than a unit of it, in no fixed direction', () => {
    const summary = ledgerOf(
      buy('3', '10'),
      sell('1', '4', { status: 'partially_filled' }),
    ).summary(TESTNET);

    expect(summary.results[0]?.closedResult).toBe('0.666666666666666667');
    expect(summary.openPositions[0]).toMatchObject({
      quantity: '2',
      cost: '6.666666666666666667',
    });
  });
});

describe('coin the bot did not record buying', () => {
  it('counts only the quantity the bot bought, takes its share of what the sell brought, and shows the rest apart', () => {
    const summary = ledgerOf(buy('10', '100'), sell('15', '180')).summary(TESTNET);

    // 10 of the 15 are the bot's: they brought 120 and cost 100.
    expect(summary.results).toEqual([{ quoteAsset: 'USDT', closedResult: '20', closedSells: 1 }]);
    expect(summary.beyondRecorded).toEqual([{ asset: 'ADA', amount: '5' }]);
    expect(summary.openPositions).toEqual([]);
  });

  it('makes no result, and no zero, from a sell when the bot recorded buying nothing', () => {
    const summary = ledgerOf(sell('7', '70')).summary(TESTNET);

    expect(summary.results).toEqual([]);
    expect(summary.beyondRecorded).toEqual([{ asset: 'ADA', amount: '7' }]);
  });

  it('lets coin the person withdrew leave without a result: the position ends, and the next round starts clean', () => {
    const summary = ledgerOf(
      buy('100', '100'),
      // The person took 40 out: the sell in full could sell only 60.
      sell('60', '90'),
      buy('10', '10'),
      sell('10', '12'),
    ).summary(TESTNET);

    // Round 1: 60 coin cost 60 and brought 90. Round 2: +2. Nothing of the 40 is a result.
    expect(summary.results).toEqual([{ quoteAsset: 'USDT', closedResult: '32', closedSells: 2 }]);
    expect(summary.openPositions).toEqual([]);
    expect(summary.beyondRecorded).toEqual([]);
  });
});

describe('the dust cycle: a buy paid in the coin, a sell in full that leaves dust, a second round trip', () => {
  const round1 = [
    // 100 bought, 0.1 of it taken as the commission: 99.9 held, at a cost of 100.
    buy('100', '100', { commissions: [{ asset: 'ADA', amount: '0.1' }] }),
    // The sell in full is cut to the exchange's step: 99 of the 99.9 are sold, 0.9 stays in the account.
    sell('99', '118.8'),
  ];

  it('gives the first round its share of the cost, cut once', () => {
    const summary = ledgerOf(...round1).summary(TESTNET);

    // 100 x 99 / 99.9 = 99.099099099099099099 (cut); 118.8 - that.
    expect(summary.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '19.700900900900900901', closedSells: 1 },
    ]);
    expect(summary.openPositions).toEqual([]);
  });

  it('does not call the dust "beyond what the bot recorded buying" when the second sell takes it with it', () => {
    const summary = ledgerOf(
      ...round1,
      buy('50', '50', { commissions: [{ asset: 'ADA', amount: '0.05' }] }),
      // The account holds 0.9 of dust and 49.95 new coin: 50 are sold, 0.05 of them from the dust.
      sell('50', '60'),
    ).summary(TESTNET);

    expect(summary.beyondRecorded).toEqual([]);
    expect(summary.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '29.640900900900900901', closedSells: 2 },
    ]);
    expect(summary.openPositions).toEqual([]);
  });

  it('still calls coin beyond the dust beyond what the bot recorded buying', () => {
    const summary = ledgerOf(
      ...round1,
      buy('50', '50', { commissions: [{ asset: 'ADA', amount: '0.05' }] }),
      // 10 more than the bot's 49.95 and than the 0.9 of dust: the person deposited coin.
      sell('60.85', '70'),
    ).summary(TESTNET);

    // 60.85 - 49.95 = 10.9 not the bot's; 0.9 of that is its dust; 10 is beyond.
    expect(summary.beyondRecorded).toEqual([{ asset: 'ADA', amount: '10' }]);
  });
});

describe("a commission in a coin that is neither of the symbol's two", () => {
  it('is not converted: it is added up apart and the result does not change', () => {
    const summary = ledgerOf(
      buy('100', '100', { commissions: [{ asset: 'BNB', amount: '0.002' }] }),
      sell('100', '120', { commissions: [{ asset: 'BNB', amount: '0.001' }] }),
    ).summary(TESTNET);

    expect(summary.results[0]?.closedResult).toBe('20');
    expect(summary.commissionsLeftOut).toEqual([{ asset: 'BNB', amount: '0.003' }]);
  });
});

describe('a sub-account switch', () => {
  it('keeps a position for each sub-account, shows the present one only, and resumes the old one when the bot comes back', () => {
    const onB = { accountExchangeUid: 'uid-b' };
    const ledger = ledgerOf(buy('10', '100'), buy('5', '60', onB));

    expect(ledger.summary(TESTNET).openPositions[0]).toMatchObject({ quantity: '10', cost: '100' });
    expect(
      ledger.summary({ network: 'testnet', accountExchangeUid: 'uid-b' }).openPositions,
    ).toEqual([expect.objectContaining({ quantity: '5', cost: '60' })]);

    // Back on A: its sell closes ITS position, at ITS cost; B's stays.
    ledger.add(sell('10', '130'));
    expect(ledger.summary(TESTNET).openPositions).toEqual([]);
    expect(ledger.summary(TESTNET).results).toEqual([
      { quoteAsset: 'USDT', closedResult: '30', closedSells: 1 },
    ]);
    expect(
      ledger.summary({ network: 'testnet', accountExchangeUid: 'uid-b' }).openPositions,
    ).toHaveLength(1);
  });

  it('does not use the coin of one sub-account to close the position of another', () => {
    const summary = ledgerOf(
      buy('10', '100'),
      sell('10', '50', { accountExchangeUid: 'uid-b' }),
    ).summary(TESTNET);

    // B sold coin B never recorded buying: it is beyond, and A's position is untouched.
    expect(summary.results).toEqual([]);
    expect(summary.openPositions[0]).toMatchObject({ quantity: '10', cost: '100' });
    expect(summary.beyondRecorded).toEqual([{ asset: 'ADA', amount: '10' }]);
  });
});

describe('networks and quote coins', () => {
  it('never mixes the testnet with the real market: every number is of one network', () => {
    const mainnet = { network: 'mainnet' } as const;
    const ledger = ledgerOf(
      buy('100', '100'),
      sell('100', '120'),
      buy('10', '100', { ...mainnet, commissions: [{ asset: 'BNB', amount: '0.01' }] }),
      sell('10', '95', mainnet),
      sell('3', '30', { ...mainnet, accountExchangeUid: 'uid-c' }),
      buy('1', '1', { ...mainnet, executedQuantity: '0' }),
    );

    expect(ledger.summary(TESTNET)).toEqual({
      results: [{ quoteAsset: 'USDT', closedResult: '20', closedSells: 1 }],
      openPositions: [],
      beyondRecorded: [],
      commissionsLeftOut: [],
      ordersLeftOut: 0,
    });
    expect(ledger.summary({ network: 'mainnet', accountExchangeUid: 'uid-a' })).toEqual({
      results: [{ quoteAsset: 'USDT', closedResult: '-5', closedSells: 1 }],
      openPositions: [],
      beyondRecorded: [{ asset: 'ADA', amount: '3' }],
      commissionsLeftOut: [{ asset: 'BNB', amount: '0.01' }],
      ordersLeftOut: 1,
    });
  });

  it('keeps a result for each quote coin and never adds one to another', () => {
    const usdc = { symbol: 'ADAUSDC', quoteAsset: 'USDC' } as const;
    const summary = ledgerOf(
      buy('10', '10'),
      sell('10', '12'),
      buy('10', '10', usdc),
      sell('10', '9', usdc),
    ).summary(TESTNET);

    expect(summary.results).toEqual([
      { quoteAsset: 'USDC', closedResult: '-1', closedSells: 1 },
      { quoteAsset: 'USDT', closedResult: '2', closedSells: 1 },
    ]);
  });
});

describe('an order the ledger cannot read', () => {
  it('is counted as left out and changes nothing else', () => {
    const ledger = ledgerOf(
      buy('10', '10'),
      buy('0', '10'),
      buy('abc', '10'),
      buy('1', '1e3'),
      buy('1', '1', { commissions: [{ asset: 'ADA', amount: '-1' }] }),
      buy('-5', '5'),
    );

    const summary = ledger.summary(TESTNET);
    expect(summary.ordersLeftOut).toBe(5);
    expect(summary.openPositions[0]).toMatchObject({ quantity: '10', cost: '10' });
    expect(summary.results).toEqual([]);
  });
});

describe('orders the exchange closed part way', () => {
  it('lets a sell closed part way take the dust an earlier sell in full left, without calling it beyond the record', () => {
    const summary = ledgerOf(
      buy('10', '100'),
      sell('9', '99'),
      buy('5', '50'),
      sell('6', '66', { status: 'partially_filled' }),
    ).summary(TESTNET);

    // 9 sold for 99 against a cost of 90 = +9; then 5 of the 6 are the bot's (they brought 55 and cost 50) = +5; the 1 left over was the dust.
    expect(summary.results).toEqual([{ quoteAsset: 'USDT', closedResult: '14', closedSells: 2 }]);
    expect(summary.beyondRecorded).toEqual([]);
    expect(summary.openPositions).toEqual([]);
  });

  it('counts a buy that was filled in part as a buy, and a later sell in full closes what it bought', () => {
    const summary = ledgerOf(
      buy('4', '40', { status: 'partially_filled' }),
      sell('4', '48'),
    ).summary(TESTNET);

    expect(summary.results).toEqual([{ quoteAsset: 'USDT', closedResult: '8', closedSells: 1 }]);
    expect(summary.openPositions).toEqual([]);
  });
});
