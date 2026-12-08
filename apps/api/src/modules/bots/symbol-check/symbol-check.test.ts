import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { ExchangeAdapterError } from '../../../exchanges/adapter.js';
import type { SymbolRules } from '../../../exchanges/exchange-order.types.js';
import { BTCUSDT_RULES } from '../../../test/fake-exchange.js';
import { createSymbolCheck, type SymbolMarket } from './symbol-check.js';

/** What a market answers about a pair: its rules, "not listed" (`null`), or a failure to ask. */
type Answer = SymbolRules | null | Error;

/** A market that remembers every pair it was asked about and answers by the pair, so "the right pair" is never assumed. */
const market = (
  answers: Readonly<Record<string, Answer>>,
  network: ExchangeNetwork = 'testnet',
  id: ExchangeId = 'binance',
): SymbolMarket & { readonly asked: string[] } => {
  const asked: string[] = [];
  return {
    id,
    network,
    asked,
    getSymbolRules: (symbol) => {
      asked.push(symbol);
      const answer = symbol in answers ? answers[symbol]! : null;
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
  };
};

const DOGE: SymbolRules = { ...BTCUSDT_RULES, symbol: 'DOGEUSDT', baseAsset: 'DOGE' };

const codeOf = (promise: Promise<void>): Promise<string> =>
  promise.then(
    () => 'passed',
    (error: unknown) => (error as { code?: string }).code ?? 'no code',
  );

describe('the check of a strategy pair against the exchange', () => {
  it('passes when every switched-on market of the exchange trades the pair', async () => {
    const testnet = market({ DOGEUSDT: DOGE });
    const mainnet = market({ DOGEUSDT: DOGE }, 'mainnet');

    await createSymbolCheck([testnet, mainnet])('DOGEUSDT', ['binance']);

    expect(testnet.asked).toEqual(['DOGEUSDT']);
    expect(mainnet.asked).toEqual(['DOGEUSDT']);
  });

  it('refuses a pair the exchange does not list', async () => {
    const check = createSymbolCheck([market({ DOGEUSDT: DOGE })]);

    expect(await codeOf(check('DOGEUSD', ['binance']))).toBe('SYMBOL_NOT_LISTED');
    expect(await codeOf(check('DEGEUSDT', ['binance']))).toBe('SYMBOL_NOT_LISTED');
  });

  it('refuses a pair that only one of the two markets lists', async () => {
    const check = createSymbolCheck([market({ DOGEUSDT: DOGE }), market({}, 'mainnet')]);

    expect(await codeOf(check('DOGEUSDT', ['binance']))).toBe('SYMBOL_NOT_LISTED');
  });

  it.each([
    ['is not trading now', { tradable: false }],
    ['cannot be bought by an amount of money', { marketBuyByQuoteAllowed: false }],
  ])('refuses a pair that %s', async (_name, change) => {
    const check = createSymbolCheck([market({ DOGEUSDT: { ...DOGE, ...change } })]);

    expect(await codeOf(check('DOGEUSDT', ['binance']))).toBe('SYMBOL_NOT_LISTED');
  });

  it('refuses when a market cannot be asked: nothing is saved on a guess', async () => {
    const check = createSymbolCheck([
      market({ DOGEUSDT: DOGE }),
      market({ DOGEUSDT: new ExchangeAdapterError('unreachable') }, 'mainnet'),
    ]);

    expect(await codeOf(check('DOGEUSDT', ['binance']))).toBe('EXCHANGE_NOT_ANSWERING');
  });

  it('says "not listed" when one market says so and another cannot be asked', async () => {
    const check = createSymbolCheck([
      market({ DOGEUSD: new ExchangeAdapterError('unreachable') }),
      market({}, 'mainnet'),
    ]);

    expect(await codeOf(check('DOGEUSD', ['binance']))).toBe('SYMBOL_NOT_LISTED');
  });

  it('refuses when no market of the strategy exchanges is switched on', async () => {
    const binance = market({ DOGEUSDT: DOGE });

    expect(await codeOf(createSymbolCheck([])('DOGEUSDT', ['binance']))).toBe(
      'EXCHANGE_NOT_ANSWERING',
    );
    expect(await codeOf(createSymbolCheck([binance])('DOGEUSDT', ['bybit']))).toBe(
      'EXCHANGE_NOT_ANSWERING',
    );
    expect(binance.asked).toEqual([]);
  });

  it('asks only the exchanges the strategy runs on', async () => {
    const bybit = market({}, 'testnet', 'bybit');

    await createSymbolCheck([market({ DOGEUSDT: DOGE }), bybit])('DOGEUSDT', ['binance']);

    expect(bybit.asked).toEqual([]);
  });

  it('lets a failure that is not the exchange pass through, to be reported as our own', async () => {
    const check = createSymbolCheck([market({ DOGEUSDT: new TypeError('a bug') })]);

    await expect(check('DOGEUSDT', ['binance'])).rejects.toThrow(TypeError);
  });
});
