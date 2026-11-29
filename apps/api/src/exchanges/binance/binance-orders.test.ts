import { describe, expect, it } from 'vitest';
import type { FailureKind } from '@app/shared';
import { ExchangeAdapterError, type ExchangeAdapterFailureReason } from '../adapter.js';
import { ExchangeOrderError } from '../exchange-order.types.js';
import {
  API_KEY,
  API_SECRET,
  NOW,
  credentials,
  fakeBinance,
  jsonResponse,
  orderReply,
  replyWriting,
  stalledResponse,
} from '../../test/binance-kit.js';
import { signQuery } from './sign.js';

const ID = 'order-1';
const buy = { symbol: 'ADAUSDT', clientOrderId: ID, quoteAmount: '10' };
const sell = { symbol: 'ADAUSDT', clientOrderId: ID, quantity: '22.2' };

const expectOrderError = async (
  promise: Promise<unknown>,
  kind: FailureKind,
  outcomeUnknown: boolean,
): Promise<ExchangeOrderError> => {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ExchangeOrderError);
  expect((error as ExchangeOrderError).kind).toBe(kind);
  expect((error as ExchangeOrderError).outcomeUnknown).toBe(outcomeUnknown);
  return error as ExchangeOrderError;
};

const expectReadFailure = async (
  promise: Promise<unknown>,
  reason: ExchangeAdapterFailureReason,
) => {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ExchangeAdapterError);
  expect((error as ExchangeAdapterError).reason).toBe(reason);
};

describe('a market buy', () => {
  it('sends one signed POST that spends a quote amount and asks for the fills', async () => {
    const { adapter, calls } = fakeBinance(jsonResponse(orderReply()));

    await adapter.placeMarketBuy(credentials, buy);

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.init.method).toBe('POST');
    expect(call.url.origin).toBe('https://testnet.binance.vision');
    expect(call.url.pathname).toBe('/api/v3/order');
    expect(call.init.headers).toEqual({ 'X-MBX-APIKEY': API_KEY });
    const signed = `symbol=ADAUSDT&side=BUY&type=MARKET&quoteOrderQty=10&newClientOrderId=${ID}&newOrderRespType=FULL&recvWindow=5000&timestamp=${NOW}`;
    expect(call.url.search.slice(1)).toBe(`${signed}&signature=${signQuery(signed, API_SECRET)}`);
    expect(call.init.redirect).toBe('error');
  });

  // An order's number has the same limit as the account id: past a JavaScript number it must still be read digit for digit.
  it('reads an order number of 19 digits digit for digit', async () => {
    const { adapter } = fakeBinance(replyWriting(orderReply(), 'orderId', '1234567890123456789'));

    await expect(adapter.placeMarketBuy(credentials, buy)).resolves.toMatchObject({
      exchangeOrderId: '1234567890123456789',
    });
  });

  it('says the order may exist when its number is past 64 bits and cannot be trusted', async () => {
    const { adapter } = fakeBinance(replyWriting(orderReply(), 'orderId', '9223372036854775808'));

    await expectOrderError(adapter.placeMarketBuy(credentials, buy), 'unknown', true);
  });

  it('never puts the secret anywhere in the request', async () => {
    const { adapter, calls } = fakeBinance(jsonResponse(orderReply()));

    await adapter.placeMarketBuy(credentials, buy);

    expect(
      JSON.stringify([calls[0]?.url.href, calls[0]?.init.headers, calls[0]?.init.body]),
    ).not.toContain(API_SECRET);
  });

  it('returns the order in our words: decimal strings, the average price, the commission by asset', async () => {
    const { adapter } = fakeBinance(jsonResponse(orderReply()));

    await expect(adapter.placeMarketBuy(credentials, buy)).resolves.toEqual({
      exchangeOrderId: '28',
      clientOrderId: ID,
      symbol: 'ADAUSDT',
      side: 'buy',
      state: 'filled',
      executedQuantity: '22.2',
      executedQuoteAmount: '10',
      averagePrice: '0.45045045',
      commissions: [{ asset: 'BNB', amount: '0.001' }],
    });
  });

  it('sums the commissions of several fills per asset, in the order they first appear, and leaves out a zero one', async () => {
    const fills = [
      { price: '1', qty: '10', commission: '0.00100000', commissionAsset: 'BNB' },
      { price: '1', qty: '5.2', commission: '0.01000000', commissionAsset: 'USDT' },
      { price: '1', qty: '5', commission: '0.00050000', commissionAsset: 'BNB' },
      { price: '1', qty: '2', commission: '0.00000000', commissionAsset: 'ADA' },
    ];
    const { adapter } = fakeBinance(jsonResponse(orderReply({ fills })));

    const placed = await adapter.placeMarketBuy(credentials, buy);

    expect(placed.commissions).toEqual([
      { asset: 'BNB', amount: '0.0015' },
      { asset: 'USDT', amount: '0.01' },
    ]);
  });

  it('reports an order that filled only in part, and one that ended unfilled, as they are', async () => {
    const partial = fakeBinance(
      jsonResponse(
        orderReply({
          status: 'PARTIALLY_FILLED',
          executedQty: '5.00000000',
          cummulativeQuoteQty: '2.25000000',
          fills: [
            { price: '0.45', qty: '5.00000000', commission: '0.00010000', commissionAsset: 'BNB' },
          ],
        }),
      ),
    );
    await expect(partial.adapter.placeMarketBuy(credentials, buy)).resolves.toMatchObject({
      state: 'partially_filled',
      executedQuantity: '5',
      executedQuoteAmount: '2.25',
      averagePrice: '0.45',
    });

    const expired = fakeBinance(
      jsonResponse(
        orderReply({
          status: 'EXPIRED',
          executedQty: '0.00000000',
          cummulativeQuoteQty: '0.00000000',
          fills: [],
        }),
      ),
    );
    await expect(expired.adapter.placeMarketBuy(credentials, buy)).resolves.toMatchObject({
      state: 'closed',
      executedQuantity: '0',
      averagePrice: null,
      commissions: [],
    });
  });

  it.each([
    ['NEW', 'open'],
    ['CANCELED', 'closed'],
    ['REJECTED', 'closed'],
    ['EXPIRED_IN_MATCH', 'closed'],
  ])('reads the status %s as %s', async (status, state) => {
    // Nothing executed, so there are no fills to add up.
    const { adapter } = fakeBinance(
      jsonResponse(
        orderReply({
          status,
          executedQty: '0.00000000',
          cummulativeQuoteQty: '0.00000000',
          fills: [],
        }),
      ),
    );

    await expect(adapter.placeMarketBuy(credentials, buy)).resolves.toMatchObject({ state });
  });
});

describe('a market sell', () => {
  it('sends one signed POST that sells a base quantity', async () => {
    const { adapter, calls } = fakeBinance(jsonResponse(orderReply({ side: 'SELL' })));

    const placed = await adapter.placeMarketSell(credentials, sell);

    expect(placed.side).toBe('sell');
    const signed = `symbol=ADAUSDT&side=SELL&type=MARKET&quantity=22.2&newClientOrderId=${ID}&newOrderRespType=FULL&recvWindow=5000&timestamp=${NOW}`;
    expect(calls[0]?.url.search.slice(1)).toBe(
      `${signed}&signature=${signQuery(signed, API_SECRET)}`,
    );
  });
});

describe('what it will not send', () => {
  const calls = async (
    run: (adapter: ReturnType<typeof fakeBinance>['adapter']) => Promise<unknown>,
  ) => {
    const { adapter, impl } = fakeBinance(jsonResponse(orderReply()));
    await run(adapter).catch(() => undefined);
    return impl.mock.calls.length;
  };

  it.each([
    ['an id that is too long', { ...buy, clientOrderId: 'x'.repeat(37) }],
    ['an id with a character Binance refuses', { ...buy, clientOrderId: 'order 1' }],
    ['an empty id', { ...buy, clientOrderId: '' }],
    ['a symbol in lower case', { ...buy, symbol: 'adausdt' }],
    ['a symbol with a separator', { ...buy, symbol: 'ADA/USDT' }],
    ['an amount of zero', { ...buy, quoteAmount: '0' }],
    ['an amount of 0.000', { ...buy, quoteAmount: '0.000' }],
    ['a negative amount', { ...buy, quoteAmount: '-5' }],
    ['an amount with an exponent', { ...buy, quoteAmount: '1e1' }],
    ['an amount that is not a number', { ...buy, quoteAmount: 'ten' }],
  ])('refuses a buy with %s, and sends nothing', async (_name, request) => {
    const { adapter, impl } = fakeBinance(jsonResponse(orderReply()));

    await expectOrderError(adapter.placeMarketBuy(credentials, request), 'unknown', false);

    expect(impl).not.toHaveBeenCalled();
  });

  it.each([
    ['a quantity of zero', { ...sell, quantity: '0' }],
    ['a quantity with an exponent', { ...sell, quantity: '2e1' }],
    ['a quantity with a sign', { ...sell, quantity: '+5' }],
  ])('refuses a sell with %s, and sends nothing', async (_name, request) => {
    expect(await calls((adapter) => adapter.placeMarketSell(credentials, request))).toBe(0);
  });

  it('refuses credentials of a shape Binance does not have, before any header can carry them', async () => {
    const { adapter, impl } = fakeBinance(jsonResponse(orderReply()));

    await expectOrderError(
      adapter.placeMarketBuy({ apiKey: 'bad key\r\nX-Injected: 1', apiSecret: API_SECRET }, buy),
      'invalid_credentials',
      false,
    );
    await expectOrderError(
      adapter.placeMarketSell({ apiKey: API_KEY, apiSecret: '' }, sell),
      'invalid_credentials',
      false,
    );

    expect(impl).not.toHaveBeenCalled();
  });
});

describe('when Binance refuses the order, so no order exists', () => {
  const refusals: readonly (readonly [string, number, unknown, FailureKind])[] = [
    [
      'not enough of the asset',
      400,
      { code: -2010, msg: 'Account has insufficient balance for requested action.' },
      'insufficient_balance',
    ],
    [
      'another rejection with the same code',
      400,
      { code: -2010, msg: 'Market is closed.' },
      'unknown',
    ],
    [
      'a symbol it does not list',
      400,
      { code: -1121, msg: 'Invalid symbol.' },
      'symbol_unsupported',
    ],
    [
      'a key it does not accept',
      401,
      { code: -2015, msg: 'Invalid API-key, IP, or permissions for action.' },
      'invalid_credentials',
    ],
    [
      'a bad signature',
      400,
      { code: -1022, msg: 'Signature for this request is not valid.' },
      'invalid_credentials',
    ],
    ['a filter failure', 400, { code: -1013, msg: 'Filter failure: NOTIONAL' }, 'unknown'],
    [
      'too much precision in an amount',
      400,
      { code: -1111, msg: 'Parameter has too much precision.' },
      'unknown',
    ],
    ['too many requests', 429, { code: -1003, msg: 'Too many requests.' }, 'transient'],
    ['a ban for them', 418, { code: -1003, msg: 'banned' }, 'transient'],
    ['the edge blocking us', 403, {}, 'transient'],
    ['our region refused', 451, {}, 'transient'],
  ];

  it.each(refusals)('%s: a final answer, outcome known', async (_name, status, body, kind) => {
    const { adapter, impl } = fakeBinance(jsonResponse(body, status));

    await expectOrderError(adapter.placeMarketBuy(credentials, buy), kind, false);
    expect(impl).toHaveBeenCalledTimes(1);
  });
});

describe('when the order may exist, so the outcome is unknown', () => {
  const unknowns: readonly (readonly [string, () => Response])[] = [
    ['a 503', () => jsonResponse({}, 503)],
    ['a 500 with its own code', () => jsonResponse({ code: -1001, msg: 'Internal error' }, 500)],
    ['a 504 with no body', () => new Response('', { status: 504 })],
    [
      '"timeout waiting for the backend" (-1007)',
      () =>
        jsonResponse(
          {
            code: -1007,
            msg: 'Timeout waiting for response from backend server. Send status unknown; execution status unknown.',
          },
          400,
        ),
    ],
    ['an unexpected reply (-1006)', () => jsonResponse({ code: -1006, msg: 'x' }, 400)],
    [
      'a refusal with no code that we can read',
      () => new Response('<html>Bad gateway</html>', { status: 400 }),
    ],
    ['a reply that stops arriving after the status', () => stalledResponse(200)],
    ['a 200 that is not JSON', () => new Response('ok', { status: 200 })],
    ['a 200 that is not an order', () => jsonResponse({ hello: 'world' })],
    [
      'a 200 for another order id',
      () => jsonResponse(orderReply({ clientOrderId: 'someone-else' })),
    ],
    ['a 200 for another symbol', () => jsonResponse(orderReply({ symbol: 'BTCUSDT' }))],
    ['a 200 for the other side', () => jsonResponse(orderReply({ side: 'SELL' }))],
    [
      'a 200 with a status we do not know',
      () => jsonResponse(orderReply({ status: 'TELEPORTED' })),
    ],
    ['a 200 whose amount is a number', () => jsonResponse(orderReply({ executedQty: 22.2 }))],
    [
      'a 200 whose amount has an exponent',
      () => jsonResponse(orderReply({ executedQty: '2.22E+1' })),
    ],
  ];

  it.each(unknowns)('%s: the caller must ask, not send again', async (_name, answer) => {
    const { adapter } = fakeBinance(answer);

    const error: unknown = await adapter.placeMarketBuy(credentials, buy).then(
      () => undefined,
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ExchangeOrderError);
    expect((error as ExchangeOrderError).outcomeUnknown).toBe(true);
  });

  it.each(unknowns)('%s: one request only', async (_name, answer) => {
    const { adapter, impl } = fakeBinance(answer);

    await adapter.placeMarketBuy(credentials, buy).catch(() => undefined);

    expect(impl).toHaveBeenCalledTimes(1);
  });

  it('calls a reply that stops arriving after its status a passing trouble, and the order possibly there', async () => {
    const { adapter, impl } = fakeBinance(stalledResponse(200));

    await expectOrderError(adapter.placeMarketBuy(credentials, buy), 'transient', true);
    expect(impl).toHaveBeenCalledTimes(1);
  });

  it('is unknown when the connection fails or the deadline passes after the request was sent, and is not retried', async () => {
    for (const failure of [
      new TypeError('fetch failed'),
      new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
    ]) {
      const { adapter, impl } = fakeBinance(failure);

      await expectOrderError(adapter.placeMarketBuy(credentials, buy), 'transient', true);
      await expectOrderError(adapter.placeMarketSell(credentials, sell), 'transient', true);
      expect(impl).toHaveBeenCalledTimes(2);
    }
  });
});

describe('the clock (-1021) - the only retry there is', () => {
  const clockError = () => jsonResponse({ code: -1021, msg: 'Timestamp outside recvWindow' }, 400);

  it("sends the order again once, with Binance's time, because the first was refused before it was processed", async () => {
    const { adapter, calls } = fakeBinance(
      clockError,
      jsonResponse({ serverTime: NOW + 60_000 }),
      jsonResponse(orderReply()),
    );

    await expect(adapter.placeMarketBuy(credentials, buy)).resolves.toMatchObject({
      state: 'filled',
    });

    expect(calls.map((call) => call.url.pathname)).toEqual([
      '/api/v3/order',
      '/api/v3/time',
      '/api/v3/order',
    ]);
    expect(calls.map((call) => call.init.method)).toEqual(['POST', 'GET', 'POST']);
    expect(calls[2]?.url.searchParams.get('timestamp')).toBe(String(NOW + 60_000));
    // It is the SAME order that is sent again: the id and every other parameter are identical, only the timestamp and its signature move.
    const same = (url: URL) =>
      [...url.searchParams.entries()].filter(
        ([name]) => name !== 'timestamp' && name !== 'signature',
      );
    expect(same(calls[2]!.url)).toEqual(same(calls[0]!.url));
    expect(calls[0]?.url.searchParams.get('newClientOrderId')).toBe(ID);
  });

  it('puts the first order request, the time question and the second order request under one deadline', async () => {
    const { adapter, calls } = fakeBinance(
      clockError,
      jsonResponse({ serverTime: NOW }),
      jsonResponse(orderReply()),
    );

    await adapter.placeMarketBuy(credentials, buy);

    expect(calls[0]?.init.signal).toBe(calls[1]?.init.signal);
    expect(calls[0]?.init.signal).toBe(calls[2]?.init.signal);
  });

  it('is a refusal with the outcome known when the clock is still wrong, and stops at three requests', async () => {
    const { adapter, impl } = fakeBinance(
      clockError,
      jsonResponse({ serverTime: NOW }),
      clockError,
    );

    await expectOrderError(adapter.placeMarketBuy(credentials, buy), 'transient', false);
    expect(impl).toHaveBeenCalledTimes(3);
  });

  it("is a refusal with the outcome known when Binance's clock cannot be read: nothing was sent after it", async () => {
    const down = fakeBinance(clockError, new Response('', { status: 503 }));
    await expectOrderError(down.adapter.placeMarketBuy(credentials, buy), 'transient', false);
    expect(down.impl).toHaveBeenCalledTimes(2);

    const garbage = fakeBinance(clockError, jsonResponse({ serverTime: 'soon' }));
    await expectOrderError(garbage.adapter.placeMarketBuy(credentials, buy), 'transient', false);

    const unreachable = fakeBinance(clockError, new TypeError('fetch failed'));
    await expectOrderError(
      unreachable.adapter.placeMarketBuy(credentials, buy),
      'transient',
      false,
    );
  });

  it('is unknown when the SECOND order request is lost: it may have been processed', async () => {
    const { adapter, impl } = fakeBinance(
      clockError,
      jsonResponse({ serverTime: NOW }),
      new TypeError('fetch failed'),
    );

    await expectOrderError(adapter.placeMarketBuy(credentials, buy), 'transient', true);
    expect(impl).toHaveBeenCalledTimes(3);
  });
});

describe('what an order error can reveal', () => {
  it("never carries the key, the secret, the signature or Binance's text", async () => {
    const text = 'Binance said: secret-reply-text insufficient balance';
    const { adapter } = fakeBinance(jsonResponse({ code: -2010, msg: text }, 400));

    const error = await expectOrderError(
      adapter.placeMarketBuy(credentials, buy),
      'insufficient_balance',
      false,
    );

    const shown = JSON.stringify([error.message, error.name, error.kind, Object.keys(error)]);
    expect(shown).not.toContain('secret-reply-text');
    expect(shown).not.toContain(API_KEY);
    expect(shown).not.toContain(API_SECRET);
  });
});

describe('asking for an order by our id', () => {
  const found = (overrides: Record<string, unknown> = {}) => {
    const { fills: _fills, ...rest } = orderReply();
    return { ...rest, ...overrides };
  };
  const trades = [
    { id: 1, price: '0.45', qty: '10', commission: '0.00040000', commissionAsset: 'BNB' },
    { id: 2, price: '0.45', qty: '12.2', commission: '0.00060000', commissionAsset: 'BNB' },
  ];

  it('finds an order that filled, and reads its trades for the commissions', async () => {
    const { adapter, calls } = fakeBinance(jsonResponse(found()), jsonResponse(trades));

    const placed = await adapter.getOrderByClientId(credentials, 'ADAUSDT', ID);

    expect(placed).toMatchObject({
      exchangeOrderId: '28',
      clientOrderId: ID,
      state: 'filled',
      executedQuantity: '22.2',
      commissions: [{ asset: 'BNB', amount: '0.001' }],
    });
    expect(calls.map((call) => call.url.pathname)).toEqual(['/api/v3/order', '/api/v3/myTrades']);
    expect(calls.map((call) => call.init.method)).toEqual(['GET', 'GET']);
    expect(calls[0]?.url.searchParams.get('origClientOrderId')).toBe(ID);
    expect(calls[0]?.url.searchParams.get('symbol')).toBe('ADAUSDT');
    expect(calls[1]?.url.searchParams.get('orderId')).toBe('28');
  });

  it('asks for the trades of an order by its number, digit for digit', async () => {
    const { adapter, calls } = fakeBinance(
      replyWriting(found(), 'orderId', '1234567890123456789'),
      jsonResponse(trades),
    );

    const placed = await adapter.getOrderByClientId(credentials, 'ADAUSDT', ID);

    expect(placed?.exchangeOrderId).toBe('1234567890123456789');
    expect(calls[1]?.url.searchParams.get('orderId')).toBe('1234567890123456789');
  });

  it('does not ask for trades when nothing was executed', async () => {
    const { adapter, impl } = fakeBinance(
      jsonResponse(
        found({ status: 'EXPIRED', executedQty: '0.00000000', cummulativeQuoteQty: '0.00000000' }),
      ),
    );

    await expect(adapter.getOrderByClientId(credentials, 'ADAUSDT', ID)).resolves.toMatchObject({
      state: 'closed',
      commissions: [],
      averagePrice: null,
    });
    expect(impl).toHaveBeenCalledTimes(1);
  });

  it('answers null when Binance has no such order (-2013): a fact, not a failure', async () => {
    const { adapter } = fakeBinance(
      jsonResponse({ code: -2013, msg: 'Order does not exist.' }, 400),
    );

    await expect(adapter.getOrderByClientId(credentials, 'ADAUSDT', ID)).resolves.toBeNull();
  });

  it('keeps "not found" and "could not ask" apart', async () => {
    await expectReadFailure(
      fakeBinance(new Response('', { status: 503 })).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'unreachable',
    );
    await expectReadFailure(
      fakeBinance(new TypeError('fetch failed')).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'unreachable',
    );
    await expectReadFailure(
      fakeBinance(jsonResponse({ code: -2015, msg: 'x' }, 401)).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'invalid_credentials',
    );
    // -2011 is "unknown order" for a cancel: not the answer to a read, so it is not "not found".
    await expectReadFailure(
      fakeBinance(jsonResponse({ code: -2011, msg: 'x' }, 400)).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'unknown',
    );
  });

  it('asks for the largest page of trades', async () => {
    const { adapter, calls } = fakeBinance(jsonResponse(found()), jsonResponse(trades));

    await adapter.getOrderByClientId(credentials, 'ADAUSDT', ID);

    expect(calls[1]?.url.searchParams.get('limit')).toBe('1000');
  });

  it('could not ask when the trades do not add up to what the order executed, or may be only the first page', async () => {
    await expectReadFailure(
      fakeBinance(jsonResponse(found()), jsonResponse([])).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'unknown',
    );
    await expectReadFailure(
      fakeBinance(jsonResponse(found()), jsonResponse([trades[0]])).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'unknown',
    );
    const page = Array.from({ length: 1000 }, () => ({
      qty: '0.0222',
      commission: '0.00000001',
      commissionAsset: 'BNB',
    }));
    await expectReadFailure(
      fakeBinance(jsonResponse(found()), jsonResponse(page)).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'unknown',
    );
    await expectReadFailure(
      fakeBinance(
        jsonResponse(found()),
        jsonResponse([{ qty: '22.2', commission: '1', commissionAsset: 'x y' }]),
      ).adapter.getOrderByClientId(credentials, 'ADAUSDT', ID),
      'unknown',
    );
  });

  it('could not ask when the trades cannot be read: the commissions would be missing', async () => {
    const { adapter } = fakeBinance(jsonResponse(found()), new Response('', { status: 503 }));

    await expectReadFailure(adapter.getOrderByClientId(credentials, 'ADAUSDT', ID), 'unreachable');
  });

  it('does not take an answer about another order, or one it cannot read', async () => {
    await expectReadFailure(
      fakeBinance(
        jsonResponse(found({ clientOrderId: 'someone-else' })),
      ).adapter.getOrderByClientId(credentials, 'ADAUSDT', ID),
      'unknown',
    );
    await expectReadFailure(
      fakeBinance(
        jsonResponse(found({ status: 'TELEPORTED' })),
        jsonResponse(trades),
      ).adapter.getOrderByClientId(credentials, 'ADAUSDT', ID),
      'unknown',
    );
    await expectReadFailure(
      fakeBinance(jsonResponse({ nothing: true })).adapter.getOrderByClientId(
        credentials,
        'ADAUSDT',
        ID,
      ),
      'unknown',
    );
  });

  it('sends nothing for an id or a symbol Binance would refuse, or for credentials of the wrong shape', async () => {
    const { adapter, impl } = fakeBinance(jsonResponse(found()));

    await expectReadFailure(
      adapter.getOrderByClientId(credentials, 'ADAUSDT', 'x'.repeat(40)),
      'unknown',
    );
    await expectReadFailure(adapter.getOrderByClientId(credentials, 'ada/usdt', ID), 'unknown');
    await expectReadFailure(
      adapter.getOrderByClientId({ apiKey: 'short', apiSecret: 's' }, 'ADAUSDT', ID),
      'invalid_credentials',
    );

    expect(impl).not.toHaveBeenCalled();
  });
});
