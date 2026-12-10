import { describe, expect, it, vi } from 'vitest';
import { replyWriting } from '../../test/binance-kit.js';
import { ExchangeAdapterError, type ExchangeAdapterFailureReason } from '../adapter.js';
import { BINANCE_TESTNET_BASE_URL, createBinanceAdapter } from './binance-adapter.js';
import { signQuery } from './sign.js';

// Published, throwaway example values from Binance's documentation.
const API_KEY = 'vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A';
const API_SECRET = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j';
const credentials = { apiKey: API_KEY, apiSecret: API_SECRET };

const NOW = 1_700_000_000_000;

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const account = (overrides: Record<string, unknown> = {}) => ({
  canTrade: true,
  canWithdraw: false,
  canDeposit: true,
  accountType: 'SPOT',
  permissions: ['SPOT'],
  uid: 354937868,
  balances: [],
  ...overrides,
});

interface Call {
  readonly url: URL;
  readonly init: RequestInit;
}

/** A stand-in for Binance: answers each call in turn and records what it was sent. */
const fakeBinance = (...answers: (Response | Error | (() => Response))[]) => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: new URL(String(input)), init: init ?? {} });
    const answer = answers[calls.length - 1] ?? answers[answers.length - 1];
    if (answer instanceof Error) throw answer;
    return typeof answer === 'function' ? answer() : (answer ?? jsonResponse(account()));
  });
  const adapter = createBinanceAdapter({
    fetchImpl: impl as unknown as typeof fetch,
    now: () => NOW,
  });
  return { adapter, calls, impl };
};

const expectFailure = async (
  promise: Promise<unknown>,
  reason: ExchangeAdapterFailureReason,
): Promise<ExchangeAdapterError> => {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ExchangeAdapterError);
  expect((error as ExchangeAdapterError).reason).toBe(reason);
  return error as ExchangeAdapterError;
};

describe('createBinanceAdapter', () => {
  it('is the binance adapter', () => {
    expect(createBinanceAdapter().id).toBe('binance');
  });

  describe('a good key', () => {
    it("returns the account's uid and what the key can do", async () => {
      const { adapter } = fakeBinance(jsonResponse(account()));

      await expect(adapter.verifyApiKey(credentials)).resolves.toEqual({
        accountId: '354937868',
        canTrade: true,
        canWithdraw: false,
      });
    });

    // The testnet writes an account id with 19 digits, more than a JavaScript number holds (found 2026-11-28).
    it.each(['9007199254740991', '9007199254740993', '1234567890123456789', '9223372036854775807'])(
      'reads the account id %s digit for digit',
      async (uid) => {
        const { adapter } = fakeBinance(replyWriting(account(), 'uid', uid));

        await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({ accountId: uid });
      },
    );

    // One bot per sub-account rests on this id: two accounts must never read as one.
    it('keeps two accounts whose ids differ only in the last digit apart', async () => {
      const ids = ['1234567890123456788', '1234567890123456789'];
      expect(Number(ids[0])).toBe(Number(ids[1]));

      const read = await Promise.all(
        ids.map((uid) =>
          fakeBinance(replyWriting(account(), 'uid', uid)).adapter.verifyApiKey(credentials),
        ),
      );

      expect(read.map((info) => info.accountId)).toEqual(ids);
    });

    it('asks the testnet, and only the testnet, with a signed read-only request', async () => {
      const { adapter, calls } = fakeBinance(jsonResponse(account()));

      await adapter.verifyApiKey(credentials);

      expect(calls).toHaveLength(1);
      const [call] = calls;
      expect(call?.url.origin).toBe(BINANCE_TESTNET_BASE_URL);
      expect(BINANCE_TESTNET_BASE_URL).toBe('https://testnet.binance.vision');
      expect(call?.url.pathname).toBe('/api/v3/account');
      expect(call?.init.method).toBe('GET');
      expect(call?.init.headers).toEqual({ 'X-MBX-APIKEY': API_KEY });
    });

    it('signs exactly the query it sends, with the secret', async () => {
      const { adapter, calls } = fakeBinance(jsonResponse(account()));

      await adapter.verifyApiKey(credentials);

      const url = calls[0]?.url as URL;
      const search = url.search.slice(1);
      const signed = search.slice(0, search.lastIndexOf('&signature='));
      expect(signed).toBe(`omitZeroBalances=true&recvWindow=5000&timestamp=${NOW}`);
      expect(url.searchParams.get('signature')).toBe(signQuery(signed, API_SECRET));
    });

    it('never puts the secret in the URL or the headers', async () => {
      const { adapter, calls } = fakeBinance(jsonResponse(account()));

      await adapter.verifyApiKey(credentials);

      const sent = JSON.stringify([calls[0]?.url.href, calls[0]?.init.headers]);
      expect(sent).not.toContain(API_SECRET);
      // The key travels in the header only, never in the URL where logs would keep it.
      expect(calls[0]?.url.href).not.toContain(API_KEY);
    });

    it('refuses to follow a redirect and gives up after a timeout', async () => {
      const { adapter, calls } = fakeBinance(jsonResponse(account()));

      await adapter.verifyApiKey(credentials);

      expect(calls[0]?.init.redirect).toBe('error');
      expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
    });

    it('ignores the withdrawal flag the testnet reports for every account (decision of 2026-11-22: a testnet-only exception)', async () => {
      // The real testnet says `canWithdraw: true` for a freshly made key (docs/binance-adapter.md, "Known limits").
      const { adapter } = fakeBinance(jsonResponse(account({ canWithdraw: true })));

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({
        canWithdraw: false,
      });
    });

    it('reports a key that cannot trade', async () => {
      const { adapter } = fakeBinance(jsonResponse(account({ canTrade: false })));

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({ canTrade: false });
    });

    it('does not count a key without the spot permission as able to trade', async () => {
      const { adapter } = fakeBinance(jsonResponse(account({ permissions: ['MARGIN'] })));

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({ canTrade: false });
    });

    it('accepts permissions listed alongside spot', async () => {
      const { adapter } = fakeBinance(jsonResponse(account({ permissions: ['MARGIN', 'SPOT'] })));

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({ canTrade: true });
    });

    it('accepts an account of type SPOT in a trade group, which lists the group and not SPOT', async () => {
      const { adapter } = fakeBinance(jsonResponse(account({ permissions: ['TRD_GRP_082'] })));

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({ canTrade: true });
    });

    it('still reads a reply whose account type is null: the type is only a sign, never a reason to refuse the reply', async () => {
      const { adapter } = fakeBinance(jsonResponse(account({ accountType: null })));

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({ canTrade: true });
    });

    it('does not count a trade group as spot when the account names no type', async () => {
      const { adapter } = fakeBinance(
        jsonResponse(account({ permissions: ['TRD_GRP_082'], accountType: undefined })),
      );

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({ canTrade: false });
    });

    it('ignores fields it does not know', async () => {
      const { adapter } = fakeBinance(jsonResponse(account({ somethingNew: { nested: [1] } })));

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({
        accountId: '354937868',
      });
    });
  });

  describe('input it will not send', () => {
    const refused: [string, string][] = [
      ['an empty key', ''],
      ['a short key', 'abc123'],
      ['a key with a space', `${API_KEY.slice(0, 20)} ${API_KEY.slice(21)}`],
      ['a key with a newline (header injection)', `${API_KEY.slice(0, 20)}\nX-Evil: 1`],
      ['a key with a carriage return', `${API_KEY.slice(0, 20)}\r${API_KEY.slice(21)}`],
      ['a key with a trailing newline', `${API_KEY}\n`],
      ['a key one character too short', 'a'.repeat(15)],
      ['a key with a non-ASCII letter', `${API_KEY.slice(0, 20)}é${API_KEY.slice(21)}`],
      ['a key with punctuation', `${API_KEY.slice(0, 20)}-${API_KEY.slice(21)}`],
      ['an oversized key', 'a'.repeat(129)],
    ];

    it.each(refused)('refuses %s without calling Binance', async (_name, apiKey) => {
      const { adapter, impl } = fakeBinance(jsonResponse(account()));

      await expectFailure(
        adapter.verifyApiKey({ apiKey, apiSecret: API_SECRET }),
        'invalid_credentials',
      );
      expect(impl).not.toHaveBeenCalled();
    });

    it.each([16, 64, 128])('accepts a key of %i characters', async (length) => {
      const { adapter, impl } = fakeBinance(jsonResponse(account()));

      await expect(
        adapter.verifyApiKey({ apiKey: 'a'.repeat(length), apiSecret: API_SECRET }),
      ).resolves.toMatchObject({ accountId: '354937868' });
      expect(impl).toHaveBeenCalledTimes(1);
    });

    it('refuses an empty secret without calling Binance', async () => {
      const { adapter, impl } = fakeBinance(jsonResponse(account()));

      await expectFailure(
        adapter.verifyApiKey({ apiKey: API_KEY, apiSecret: '' }),
        'invalid_credentials',
      );
      expect(impl).not.toHaveBeenCalled();
    });
  });

  describe('Binance says the key is not accepted', () => {
    const rejections: [string, number, number][] = [
      ['-2015 invalid key, IP or permissions', 401, -2015],
      ['-2014 key format invalid', 401, -2014],
      ['-2008 invalid key id', 401, -2008],
      ['-1022 invalid signature', 400, -1022],
    ];

    it.each(rejections)('%s', async (_name, status, code) => {
      const { adapter } = fakeBinance(jsonResponse({ code, msg: 'text we never show' }, status));

      await expectFailure(adapter.verifyApiKey(credentials), 'invalid_credentials');
    });

    it('treats a bare 401 as not accepted', async () => {
      const { adapter } = fakeBinance(new Response('', { status: 401 }));

      await expectFailure(adapter.verifyApiKey(credentials), 'invalid_credentials');
    });
  });

  describe('Binance cannot be reached, or is limiting us', () => {
    const outages: [string, number][] = [
      ['429 too many requests', 429],
      ['418 banned for it', 418],
      ['403 blocked at the edge', 403],
      ['451 refused for the region we are hosted in', 451],
      ['500', 500],
      ['502', 502],
      ['503', 503],
      ['504', 504],
    ];

    it.each(outages)('%s is worth retrying', async (_name, status) => {
      const { adapter } = fakeBinance(new Response('<html>nope</html>', { status }));

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
    });

    it('treats a network failure as unreachable', async () => {
      const { adapter } = fakeBinance(new TypeError('fetch failed'));

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
    });

    it('treats a timeout as unreachable', async () => {
      const { adapter } = fakeBinance(new DOMException('The operation timed out', 'TimeoutError'));

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
    });

    it('treats a reply that stalls while it is being read as unreachable', async () => {
      const stalled = Object.assign(new Response('', { status: 200 }), {
        text: () => Promise.reject(new DOMException('The operation timed out', 'TimeoutError')),
      });
      const { adapter } = fakeBinance(stalled);

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
    });

    it('treats a connection that drops in the middle of a reply as unreachable', async () => {
      const dropped = Object.assign(new Response('', { status: 200 }), {
        text: () => Promise.reject(new TypeError('terminated')),
      });
      const { adapter } = fakeBinance(dropped);

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
    });

    it('treats a refused redirect as unreachable and never follows it', async () => {
      const { adapter } = fakeBinance(new TypeError('redirect mode is set to error'));

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
    });
  });

  describe('a reply it does not understand', () => {
    it('does not guess from an unfamiliar client error', async () => {
      const { adapter } = fakeBinance(
        jsonResponse({ code: -1100, msg: 'Illegal characters' }, 400),
      );

      await expectFailure(adapter.verifyApiKey(credentials), 'unknown');
    });

    it('does not guess from a 404, or an error body that is not JSON', async () => {
      await expectFailure(
        fakeBinance(new Response('not found', { status: 404 })).adapter.verifyApiKey(credentials),
        'unknown',
      );
      await expectFailure(
        fakeBinance(new Response('{oops', { status: 400 })).adapter.verifyApiKey(credentials),
        'unknown',
      );
    });

    // A reply that arrived whole but cannot be parsed is one we could not understand, never one that did not arrive.
    it('does not take a reply nested too deeply to parse for a reply that never arrived', async () => {
      const deep = `${'['.repeat(100_000)}${']'.repeat(100_000)}`;

      await expectFailure(
        fakeBinance(new Response(deep, { status: 200 })).adapter.verifyApiKey(credentials),
        'unknown',
      );
    });

    const malformed: [string, () => Response][] = [
      ['not JSON', () => new Response('<html>', { status: 200 })],
      ['an empty body', () => new Response('', { status: 200 })],
      ['null', () => jsonResponse(null)],
      ['an array', () => jsonResponse([])],
      ['no uid', () => jsonResponse(account({ uid: undefined }))],
      ['a uid that is a string', () => jsonResponse(account({ uid: '354937868' }))],
      ['a uid of zero', () => jsonResponse(account({ uid: 0 }))],
      ['a negative uid', () => jsonResponse(account({ uid: -5 }))],
      ['a fractional uid', () => jsonResponse(account({ uid: 1.5 }))],
      ['a uid past 64 bits', () => replyWriting(account(), 'uid', '9223372036854775808')],
      ['a big uid written as a power', () => replyWriting(account(), 'uid', '1.2e19')],
      [
        'no canWithdraw (never assumed false)',
        () => jsonResponse(account({ canWithdraw: undefined })),
      ],
      ['canWithdraw as a string', () => jsonResponse(account({ canWithdraw: 'false' }))],
      ['no canTrade', () => jsonResponse(account({ canTrade: undefined }))],
      ['no permissions list', () => jsonResponse(account({ permissions: undefined }))],
    ];

    it.each(malformed)('refuses a 200 with %s', async (_name, respond) => {
      const { adapter } = fakeBinance(respond);

      await expectFailure(adapter.verifyApiKey(credentials), 'unknown');
    });
  });

  describe('our clock is off (-1021)', () => {
    const clockError = () =>
      jsonResponse({ code: -1021, msg: 'Timestamp outside recvWindow' }, 400);

    it("retries once with Binance's own time and succeeds", async () => {
      const { adapter, calls } = fakeBinance(
        clockError,
        jsonResponse({ serverTime: NOW + 60_000 }),
        jsonResponse(account()),
      );

      await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({
        accountId: '354937868',
      });

      expect(calls.map((call) => call.url.pathname)).toEqual([
        '/api/v3/account',
        '/api/v3/time',
        '/api/v3/account',
      ]);
      expect(calls[0]?.url.searchParams.get('timestamp')).toBe(String(NOW));
      expect(calls[2]?.url.searchParams.get('timestamp')).toBe(String(NOW + 60_000));
    });

    it('signs the retry again, over the new timestamp', async () => {
      const { adapter, calls } = fakeBinance(
        clockError,
        jsonResponse({ serverTime: NOW + 60_000 }),
        jsonResponse(account()),
      );

      await adapter.verifyApiKey(credentials);

      const retry = calls[2]?.url as URL;
      expect(retry.searchParams.get('signature')).toBe(
        signQuery(`omitZeroBalances=true&recvWindow=5000&timestamp=${NOW + 60_000}`, API_SECRET),
      );
    });

    it('puts the whole check, retry included, under one deadline', async () => {
      const { adapter, calls } = fakeBinance(
        clockError,
        jsonResponse({ serverTime: NOW }),
        jsonResponse(account()),
      );

      await adapter.verifyApiKey(credentials);

      expect(calls).toHaveLength(3);
      expect(calls[0]?.init.signal).toBe(calls[1]?.init.signal);
      expect(calls[0]?.init.signal).toBe(calls[2]?.init.signal);
    });

    it('does not send the key to the public time endpoint', async () => {
      const { adapter, calls } = fakeBinance(
        clockError,
        jsonResponse({ serverTime: NOW }),
        jsonResponse(account()),
      );

      await adapter.verifyApiKey(credentials);

      expect(calls[1]?.init.headers).toEqual({});
      expect(calls[1]?.url.search).toBe('');
    });

    it('gives up after one retry, as unreachable: the clock is not the key', async () => {
      const { adapter, calls } = fakeBinance(
        clockError,
        jsonResponse({ serverTime: NOW }),
        clockError,
      );

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
      expect(calls).toHaveLength(3);
    });

    it('is unreachable when the time endpoint is down', async () => {
      const { adapter } = fakeBinance(clockError, new Response('', { status: 503 }));

      await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
    });

    it('does not trust a time reply that is not a time', async () => {
      const { adapter } = fakeBinance(clockError, jsonResponse({ serverTime: 'soon' }));

      await expectFailure(adapter.verifyApiKey(credentials), 'unknown');
    });

    it('still reports a rejected key on the retry', async () => {
      const { adapter } = fakeBinance(
        clockError,
        jsonResponse({ serverTime: NOW }),
        jsonResponse({ code: -2015, msg: 'x' }, 401),
      );

      await expectFailure(adapter.verifyApiKey(credentials), 'invalid_credentials');
    });
  });

  describe('what an error can reveal', () => {
    it('never carries the key, the secret, the signature or the reply text', async () => {
      const replyText = 'Binance said this: secret-reply-text';
      const cases: (Response | Error)[] = [
        jsonResponse({ code: -2015, msg: replyText }, 401),
        jsonResponse({ code: -1100, msg: replyText }, 400),
        new Response(replyText, { status: 502 }),
        new TypeError(`fetch failed for ${API_KEY} ${API_SECRET}`),
        jsonResponse(account({ uid: 'x', note: replyText })),
      ];

      for (const answer of cases) {
        const { adapter, calls } = fakeBinance(answer);
        const error = await adapter.verifyApiKey(credentials).then(
          () => undefined,
          (e: unknown) => e as ExchangeAdapterError,
        );
        expect(error).toBeInstanceOf(ExchangeAdapterError);

        const visible = JSON.stringify({
          message: error?.message,
          name: error?.name,
          reason: error?.reason,
          own: Object.getOwnPropertyNames(error),
          cause: (error as { cause?: unknown } | undefined)?.cause,
        });
        expect(visible).not.toContain(API_KEY);
        expect(visible).not.toContain(API_SECRET);
        expect(visible).not.toContain('secret-reply-text');
        expect(visible).not.toContain(
          calls[0]?.url.searchParams.get('signature') ?? 'no-signature',
        );
      }
    });
  });
});
