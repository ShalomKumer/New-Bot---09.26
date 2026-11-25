import { describe, expect, it } from 'vitest';
import { ExchangeAdapterError } from '../adapter.js';
import { parseKeyRestrictions, scopeOf } from './binance-key-restrictions.js';

/** A key as the exchange's page of `apiRestrictions` shows it: every field of its documentation, with the values of a good trade-only key locked to an address. */
const goodKey = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  ipRestrict: true,
  createTime: 1623840271000,
  enableReading: true,
  enableWithdrawals: false,
  enableInternalTransfer: false,
  enableMargin: false,
  enableFutures: false,
  permitsUniversalTransfer: false,
  enableVanillaOptions: false,
  enableFixApiTrade: false,
  enableFixReadOnly: true,
  enableSpotAndMarginTrading: true,
  enablePortfolioMarginTrading: false,
  ...overrides,
});

describe('a key that is safe to keep', () => {
  it('trades on the spot market, is locked to an address, and may do nothing else - the one key that is verified', () => {
    const restrictions = parseKeyRestrictions(goodKey());

    expect(restrictions).toEqual({
      ipLocked: true,
      spotTrading: true,
      movesFunds: [],
      tooBroad: [],
    });
    expect(scopeOf(restrictions)).toBe('verified');
  });

  it('may also read, and read through the FIX protocol: those two change nothing', () => {
    const restrictions = parseKeyRestrictions(
      goodKey({ enableReading: true, enableFixReadOnly: true }),
    );

    expect(scopeOf(restrictions)).toBe('verified');
    expect(restrictions.tooBroad).toEqual([]);
  });
});

describe('a key that can move money', () => {
  it.each(['enableWithdrawals', 'enableInternalTransfer', 'permitsUniversalTransfer'])(
    'is read as one that can withdraw when %s is on, and it is named',
    (flag) => {
      const restrictions = parseKeyRestrictions(goodKey({ [flag]: true }));

      expect(restrictions.movesFunds).toEqual([flag]);
    },
  );

  it('names every one of them when several are on', () => {
    const restrictions = parseKeyRestrictions(
      goodKey({ enableWithdrawals: true, permitsUniversalTransfer: true }),
    );

    expect(restrictions.movesFunds).toEqual(['enableWithdrawals', 'permitsUniversalTransfer']);
  });

  it('is what the documentation’s own example shows: its transfer flags are on, so that key is not a trade-only key', () => {
    const documentationExample = goodKey({
      ipRestrict: false,
      enableInternalTransfer: true,
      permitsUniversalTransfer: true,
      enableSpotAndMarginTrading: false,
      enablePortfolioMarginTrading: true,
    });

    const restrictions = parseKeyRestrictions(documentationExample);

    expect(restrictions.movesFunds).toEqual(['enableInternalTransfer', 'permitsUniversalTransfer']);
    expect(restrictions.tooBroad).toEqual(['enablePortfolioMarginTrading']);
    expect(restrictions.spotTrading).toBe(false);
  });
});

describe('a key that can do more than spot trading', () => {
  it.each([
    'enableMargin',
    'enableFutures',
    'enableVanillaOptions',
    'enableFixApiTrade',
    'enablePortfolioMarginTrading',
  ])('is too broad when %s is on', (flag) => {
    const restrictions = parseKeyRestrictions(goodKey({ [flag]: true }));

    expect(restrictions.tooBroad).toEqual([flag]);
    expect(scopeOf(restrictions)).toBe('too_broad');
  });

  it('is too broad for a permission nobody here has heard of: an allowlist, so what Binance adds later is refused until it is decided', () => {
    const restrictions = parseKeyRestrictions(goodKey({ enableSomethingNew: true }));

    expect(restrictions.tooBroad).toEqual(['enableSomethingNew']);
    expect(scopeOf(restrictions)).toBe('too_broad');
    // The same for the other family of names the page uses.
    expect(parseKeyRestrictions(goodKey({ permitsAnotherThing: true })).tooBroad).toEqual([
      'permitsAnotherThing',
    ]);
  });

  it('is too broad for a new permission whatever it is called: it need not look like `enable...`', () => {
    expect(parseKeyRestrictions(goodKey({ canTradeFutures: true })).tooBroad).toEqual([
      'canTradeFutures',
    ]);
    expect(parseKeyRestrictions(goodKey({ allow_x: true })).tooBroad).toEqual(['allow_x']);
    expect(scopeOf(parseKeyRestrictions(goodKey({ somethingElse: true })))).toBe('too_broad');
  });

  it('does not take a field that is not a permission for one: a time, a text, a number', () => {
    const restrictions = parseKeyRestrictions(
      goodKey({ createTime: 1623840271000, note: 'x', tradingAuthorityExpirationTime: 1 }),
    );

    expect(restrictions.tooBroad).toEqual([]);
    expect(scopeOf(restrictions)).toBe('verified');
  });

  it('does not mind a new permission that is off', () => {
    expect(scopeOf(parseKeyRestrictions(goodKey({ enableSomethingNew: false })))).toBe('verified');
  });

  it('is reported as too broad before it is reported as not locked to an address', () => {
    const restrictions = parseKeyRestrictions(goodKey({ enableFutures: true, ipRestrict: false }));

    expect(scopeOf(restrictions)).toBe('too_broad');
  });
});

describe('a key that is not locked to an address', () => {
  it('is refused as such: anyone who holds it could trade from anywhere', () => {
    const restrictions = parseKeyRestrictions(goodKey({ ipRestrict: false }));

    expect(restrictions.ipLocked).toBe(false);
    expect(scopeOf(restrictions)).toBe('not_ip_restricted');
  });
});

describe('a key that cannot trade', () => {
  it('says so, so that the caller refuses it', () => {
    expect(parseKeyRestrictions(goodKey({ enableSpotAndMarginTrading: false })).spotTrading).toBe(
      false,
    );
  });
});

describe('a reply that cannot be read', () => {
  const unreadable = (body: unknown): void => {
    expect(() => parseKeyRestrictions(body)).toThrow(ExchangeAdapterError);
    try {
      parseKeyRestrictions(body);
    } catch (error) {
      expect((error as ExchangeAdapterError).reason).toBe('unknown');
    }
  };

  it.each([
    'ipRestrict',
    'enableSpotAndMarginTrading',
    'enableWithdrawals',
    'enableInternalTransfer',
    'permitsUniversalTransfer',
  ])(
    'is refused when the field %s is missing - a field that is gone must never read as "off"',
    (field) => {
      const body = goodKey();
      delete body[field];

      unreadable(body);
    },
  );

  it('is refused when a required field is not a boolean', () => {
    unreadable(goodKey({ enableWithdrawals: 'false' }));
    unreadable(goodKey({ ipRestrict: 1 }));
    unreadable(goodKey({ enableSpotAndMarginTrading: null }));
  });

  it('is refused when a permission field of a name we do not know has a value that is not a boolean', () => {
    unreadable(goodKey({ enableSomethingNew: 'yes' }));
  });

  it('is refused when it is not an object at all', () => {
    unreadable(undefined);
    unreadable(null);
    unreadable('{}');
    unreadable([]);
    unreadable(42);
  });
});

describe('what is reported', () => {
  it('is only plain names of fields, and never a value or a name of any other shape the reply carried', () => {
    const restrictions = parseKeyRestrictions(
      goodKey({
        enableMargin: true,
        'enable margin; DROP': true,
        secretNote: 'LEAK',
        apiKey: 'LEAK',
      }),
    );

    expect(JSON.stringify(restrictions)).not.toContain('LEAK');
    expect(JSON.stringify(restrictions)).not.toContain('DROP');
    // The odd name is still a permission that is on, so the key is too broad - but it is reported without its name.
    expect(restrictions.tooBroad).toEqual(['enableMargin', 'unnamedPermission']);
  });
});
