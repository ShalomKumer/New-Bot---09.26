import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ExchangeAdapterError } from '../adapter.js';
import { createBinanceHttp } from './binance-http.js';
import {
  SYMBOL_NOT_LISTED_TTL_MS,
  SYMBOL_RULES_TTL_MS,
  createSymbolRulesReader,
} from './binance-symbol-rules.js';
import { jsonResponse } from '../../test/binance-kit.js';

/** Real replies from the testnet's `exchangeInfo` (public, fetched on 2026-11-22). */
const fixture = (symbol: string): unknown =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/exchange-info-${symbol}.json`, import.meta.url), 'utf8'),
  );

/** A reader over a stand-in for Binance that answers in turn; `clock` moves the cache's time. */
const reader = (...answers: (Response | Error)[]) => {
  const calls: URL[] = [];
  const headers: RequestInit['headers'][] = [];
  const clock = { at: 1_000_000 };
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push(new URL(String(input)));
    headers.push(init?.headers);
    const answer = answers[calls.length - 1] ?? answers[answers.length - 1];
    if (answer instanceof Error) throw answer;
    return answer as Response;
  });
  const http = createBinanceHttp({
    fetchImpl: fetchImpl as unknown as typeof fetch,
    now: () => clock.at,
  });
  return {
    read: createSymbolRulesReader({ http, now: () => clock.at }),
    calls,
    headers,
    clock,
    fetchImpl,
  };
};

/** The ADAUSDT reply with a filter or a field changed. */
const adaWith = (
  change: (symbol: Record<string, unknown> & { filters: Record<string, unknown>[] }) => void,
) => {
  const info = structuredClone(fixture('ADAUSDT')) as {
    symbols: (Record<string, unknown> & { filters: Record<string, unknown>[] })[];
  };
  change(info.symbols[0]!);
  return jsonResponse(info);
};

describe('the rules of a symbol, from real replies', () => {
  it('reads ADAUSDT: a market step of 0 means the lot step, and the minimum notional counts for market orders', async () => {
    const { read } = reader(jsonResponse(fixture('ADAUSDT')));

    await expect(read('ADAUSDT')).resolves.toEqual({
      symbol: 'ADAUSDT',
      baseAsset: 'ADA',
      quoteAsset: 'USDT',
      tradable: true,
      marketBuyByQuoteAllowed: true,
      quoteDecimals: 8,
      marketSellStep: '0.1',
      marketSellMinQuantity: '0.1',
      marketSellMaxQuantity: '900000',
      minQuoteAmount: '5',
    });
  });

  it('reads BTCUSDT the same way', async () => {
    const { read } = reader(jsonResponse(fixture('BTCUSDT')));

    await expect(read('BTCUSDT')).resolves.toEqual({
      symbol: 'BTCUSDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      tradable: true,
      marketBuyByQuoteAllowed: true,
      quoteDecimals: 8,
      marketSellStep: '0.00001',
      marketSellMinQuantity: '0.00001',
      marketSellMaxQuantity: '133.97193096',
      minQuoteAmount: '5',
    });
  });

  it('takes the assets from the reply, never from cutting up the symbol', async () => {
    const { read } = reader(
      adaWith((symbol) => {
        symbol['baseAsset'] = 'LDADA';
        symbol['quoteAsset'] = 'FDUSD';
      }),
    );

    await expect(read('ADAUSDT')).resolves.toMatchObject({
      baseAsset: 'LDADA',
      quoteAsset: 'FDUSD',
    });
  });

  it('asks the public endpoint for that symbol only, with no key and no signature', async () => {
    const { read, calls, headers } = reader(jsonResponse(fixture('ADAUSDT')));

    await read('ADAUSDT');

    expect(calls[0]?.origin).toBe('https://testnet.binance.vision');
    expect(calls[0]?.pathname).toBe('/api/v3/exchangeInfo');
    expect(calls[0]?.search).toBe('?symbol=ADAUSDT');
    expect(headers[0]).toEqual({});
  });
});

describe('how the filters are read', () => {
  it("uses the market's own step and the stricter of the two minimums when the market filter has a step", async () => {
    const { read } = reader(
      adaWith((symbol) => {
        const market = symbol.filters.find((f) => f['filterType'] === 'MARKET_LOT_SIZE')!;
        market['stepSize'] = '1.00000000';
        market['minQty'] = '3.00000000';
      }),
    );

    await expect(read('ADAUSDT')).resolves.toMatchObject({
      marketSellStep: '1',
      marketSellMinQuantity: '3',
    });
  });

  it('counts no minimum value for a market order when the exchange says it does not apply', async () => {
    const { read } = reader(
      adaWith((symbol) => {
        const notional = symbol.filters.find((f) => f['filterType'] === 'NOTIONAL')!;
        notional['applyMinToMarket'] = false;
      }),
    );

    await expect(read('ADAUSDT')).resolves.toMatchObject({ minQuoteAmount: '0' });
  });

  it('reads the older MIN_NOTIONAL filter, which names market orders as applyToMarket', async () => {
    const applied = reader(
      adaWith((symbol) => {
        symbol.filters = symbol.filters.filter((f) => f['filterType'] !== 'NOTIONAL');
        symbol.filters.push({
          filterType: 'MIN_NOTIONAL',
          minNotional: '10.00000000',
          applyToMarket: true,
          avgPriceMins: 5,
        });
      }),
    );
    await expect(applied.read('ADAUSDT')).resolves.toMatchObject({ minQuoteAmount: '10' });

    const notApplied = reader(
      adaWith((symbol) => {
        symbol.filters = symbol.filters.filter((f) => f['filterType'] !== 'NOTIONAL');
        symbol.filters.push({
          filterType: 'MIN_NOTIONAL',
          minNotional: '10.00000000',
          applyToMarket: false,
        });
      }),
    );
    await expect(notApplied.read('ADAUSDT')).resolves.toMatchObject({ minQuoteAmount: '0' });
  });

  it('says a symbol is not tradable when it is not TRADING or spot trading is off', async () => {
    const halted = reader(
      adaWith((symbol) => {
        symbol['status'] = 'BREAK';
      }),
    );
    await expect(halted.read('ADAUSDT')).resolves.toMatchObject({ tradable: false });

    const noSpot = reader(
      adaWith((symbol) => {
        symbol['isSpotTradingAllowed'] = false;
      }),
    );
    await expect(noSpot.read('ADAUSDT')).resolves.toMatchObject({ tradable: false });
  });

  it('carries whether a market buy may name the amount to spend', async () => {
    const { read } = reader(
      adaWith((symbol) => {
        symbol['quoteOrderQtyMarketAllowed'] = false;
      }),
    );

    await expect(read('ADAUSDT')).resolves.toMatchObject({ marketBuyByQuoteAllowed: false });
  });
});

describe('the step and the maximum of a market sell', () => {
  it('refuses a symbol whose market step is not a multiple of its lot step: a quantity floored to it could fail the lot size', async () => {
    const { read } = reader(
      adaWith((symbol) => {
        const market = symbol.filters.find((f) => f['filterType'] === 'MARKET_LOT_SIZE')!;
        market['stepSize'] = '0.15000000';
      }),
    );

    await expect(read('ADAUSDT')).rejects.toMatchObject({ reason: 'unknown' });
  });

  it('accepts a market step that is a multiple of the lot step', async () => {
    const { read } = reader(
      adaWith((symbol) => {
        symbol.filters.find((f) => f['filterType'] === 'MARKET_LOT_SIZE')!['stepSize'] =
          '0.50000000';
      }),
    );

    await expect(read('ADAUSDT')).resolves.toMatchObject({ marketSellStep: '0.5' });
  });

  it('takes the smaller of the maximums that are set, and none when both are 0', async () => {
    const market = reader(
      adaWith((symbol) => {
        symbol.filters.find((f) => f['filterType'] === 'MARKET_LOT_SIZE')!['maxQty'] =
          '500.00000000';
      }),
    );
    await expect(market.read('ADAUSDT')).resolves.toMatchObject({ marketSellMaxQuantity: '500' });

    const none = reader(
      adaWith((symbol) => {
        symbol.filters.find((f) => f['filterType'] === 'MARKET_LOT_SIZE')!['maxQty'] = '0.00000000';
        symbol.filters.find((f) => f['filterType'] === 'LOT_SIZE')!['maxQty'] = '0.00000000';
      }),
    );
    await expect(none.read('ADAUSDT')).resolves.toMatchObject({ marketSellMaxQuantity: null });
  });
});

describe('what it will not guess', () => {
  it("refuses an asset that is not of Binance's shape, since it is written to records, logs and screens", async () => {
    const { read } = reader(
      adaWith((symbol) => {
        symbol['baseAsset'] = 'ADA\n[x]';
      }),
    );

    await expect(read('ADAUSDT')).rejects.toMatchObject({ reason: 'unknown' });
  });

  it.each([
    [
      'no LOT_SIZE filter',
      (s: { filters: Record<string, unknown>[] }) => {
        s.filters = s.filters.filter((f) => f['filterType'] !== 'LOT_SIZE');
      },
    ],
    [
      'a lot step of zero',
      (s: { filters: Record<string, unknown>[] }) => {
        s.filters.find((f) => f['filterType'] === 'LOT_SIZE')!['stepSize'] = '0.00000000';
      },
    ],
    [
      'a step that is not a number',
      (s: { filters: Record<string, unknown>[] }) => {
        s.filters.find((f) => f['filterType'] === 'LOT_SIZE')!['stepSize'] = 'tiny';
      },
    ],
    [
      'a step with an exponent',
      (s: { filters: Record<string, unknown>[] }) => {
        s.filters.find((f) => f['filterType'] === 'LOT_SIZE')!['stepSize'] = '1e-1';
      },
    ],
    [
      'a malformed notional filter',
      (s: { filters: Record<string, unknown>[] }) => {
        s.filters.find((f) => f['filterType'] === 'NOTIONAL')!['minNotional'] = 5;
      },
    ],
  ])('fails as unknown for %s', async (_name, change) => {
    const { read } = reader(adaWith(change as never));

    await expect(read('ADAUSDT')).rejects.toMatchObject({ reason: 'unknown' });
  });

  it('fails as unknown for a reply that is not exchangeInfo', async () => {
    await expect(reader(jsonResponse({ hello: 1 })).read('ADAUSDT')).rejects.toBeInstanceOf(
      ExchangeAdapterError,
    );
    await expect(
      reader(new Response('<html>', { status: 200 })).read('ADAUSDT'),
    ).rejects.toMatchObject({ reason: 'unknown' });
  });

  it('says null for a symbol the exchange does not list, however it says so', async () => {
    const invalid = reader(jsonResponse({ code: -1121, msg: 'Invalid symbol.' }, 400));
    await expect(invalid.read('NOPEUSDT')).resolves.toBeNull();

    const empty = reader(jsonResponse({ timezone: 'UTC', symbols: [] }));
    await expect(empty.read('NOPEUSDT')).resolves.toBeNull();

    const other = reader(jsonResponse(fixture('BTCUSDT')));
    await expect(other.read('ADAUSDT')).resolves.toBeNull();
  });

  it('is "could not ask" when Binance cannot be reached', async () => {
    await expect(reader(new Response('', { status: 503 })).read('ADAUSDT')).rejects.toMatchObject({
      reason: 'unreachable',
    });
    await expect(reader(new TypeError('fetch failed')).read('ADAUSDT')).rejects.toMatchObject({
      reason: 'unreachable',
    });
  });

  it.each(['ada/usdt', 'adausdt', 'AD', '', 'ADAUSDT&x=1', 'A'.repeat(21)])(
    'sends nothing for the symbol %j',
    async (symbol) => {
      const { read, fetchImpl } = reader(jsonResponse(fixture('ADAUSDT')));

      await expect(read(symbol)).rejects.toBeInstanceOf(ExchangeAdapterError);

      expect(fetchImpl).not.toHaveBeenCalled();
    },
  );
});

describe('the cache', () => {
  it('asks once for ten minutes, per symbol', async () => {
    const { read, calls, clock } = reader(
      jsonResponse(fixture('ADAUSDT')),
      jsonResponse(fixture('BTCUSDT')),
    );

    await read('ADAUSDT');
    clock.at += SYMBOL_RULES_TTL_MS - 1;
    await read('ADAUSDT');
    expect(calls).toHaveLength(1);

    await read('BTCUSDT');
    expect(calls).toHaveLength(2);
  });

  it('asks again once the ten minutes have passed', async () => {
    const { read, calls, clock } = reader(
      jsonResponse(fixture('ADAUSDT')),
      jsonResponse(fixture('ADAUSDT')),
    );

    await read('ADAUSDT');
    clock.at += SYMBOL_RULES_TTL_MS;
    await read('ADAUSDT');

    expect(calls).toHaveLength(2);
  });

  it('keeps no failure: the next ask goes to the exchange', async () => {
    const { read, calls } = reader(
      new Response('', { status: 503 }),
      jsonResponse(fixture('ADAUSDT')),
    );

    await expect(read('ADAUSDT')).rejects.toBeInstanceOf(ExchangeAdapterError);
    await expect(read('ADAUSDT')).resolves.toMatchObject({ symbol: 'ADAUSDT' });
    expect(calls).toHaveLength(2);
  });

  it('remembers "not listed" for a minute, so a flood of signals for one is not a flood of questions', async () => {
    const { read, calls, clock } = reader(
      jsonResponse({ code: -1121, msg: 'Invalid symbol.' }, 400),
      jsonResponse({ code: -1121, msg: 'Invalid symbol.' }, 400),
    );

    await expect(read('NOPEUSDT')).resolves.toBeNull();
    await expect(read('NOPEUSDT')).resolves.toBeNull();
    expect(calls).toHaveLength(1);

    clock.at += SYMBOL_NOT_LISTED_TTL_MS;
    await expect(read('NOPEUSDT')).resolves.toBeNull();
    expect(calls).toHaveLength(2);
  });

  it('shares one request among questions about the same symbol at the same moment', async () => {
    const { read, calls } = reader(jsonResponse(fixture('ADAUSDT')));

    const answers = await Promise.all([read('ADAUSDT'), read('ADAUSDT'), read('ADAUSDT')]);

    expect(calls).toHaveLength(1);
    expect(answers[0]).toBe(answers[1]);
    expect(answers[1]).toBe(answers[2]);
  });
});
