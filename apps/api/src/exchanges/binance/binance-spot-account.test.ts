import { describe, expect, it } from 'vitest';
import { isSpotAccount } from './binance-spot-account.js';

describe('a spot account', () => {
  it('is one that lists SPOT among its permissions, with a type or without one', () => {
    expect(isSpotAccount({ permissions: ['SPOT'] })).toBe(true);
    expect(isSpotAccount({ permissions: ['SPOT'], accountType: 'SPOT' })).toBe(true);
    expect(isSpotAccount({ permissions: ['MARGIN', 'SPOT'], accountType: 'SPOT' })).toBe(true);
  });

  it('is one that lists SPOT whatever odd type it names: the type only ever adds a way in', () => {
    expect(isSpotAccount({ permissions: ['SPOT'], accountType: null })).toBe(true);
    expect(isSpotAccount({ permissions: ['SPOT'], accountType: 7 })).toBe(true);
  });

  it('is one of type SPOT in a trade group, which lists the group and not SPOT: the reply of a real sub-account on 2026-12-10', () => {
    expect(isSpotAccount({ permissions: ['TRD_GRP_082'], accountType: 'SPOT' })).toBe(true);
    expect(
      isSpotAccount({ permissions: ['TRD_GRP_002', 'TRD_GRP_082'], accountType: 'SPOT' }),
    ).toBe(true);
  });
});

describe('not a spot account', () => {
  it('is one of type SPOT whose permissions name neither SPOT nor a trade group', () => {
    expect(isSpotAccount({ permissions: ['MARGIN'], accountType: 'SPOT' })).toBe(false);
    expect(isSpotAccount({ permissions: [], accountType: 'SPOT' })).toBe(false);
  });

  it('is one in a trade group whose type is missing or is not SPOT: the group alone says nothing of the market', () => {
    expect(isSpotAccount({ permissions: ['TRD_GRP_082'] })).toBe(false);
    expect(isSpotAccount({ permissions: ['TRD_GRP_082'], accountType: 'MARGIN' })).toBe(false);
    expect(isSpotAccount({ permissions: ['TRD_GRP_082'], accountType: 'spot' })).toBe(false);
  });

  it.each([null, 5, ['SPOT'], { type: 'SPOT' }])(
    'is one in a trade group whose type is not the string SPOT but %j',
    (odd) => {
      expect(isSpotAccount({ permissions: ['TRD_GRP_082'], accountType: odd })).toBe(false);
    },
  );

  it.each([
    'TRD_GRP_',
    'trd_grp_082',
    'TRD_GRP_082X',
    'X_TRD_GRP_082',
    'TRD_GRP_08 2',
    ' TRD_GRP_082',
  ])(
    'is one of type SPOT whose only entry looks like a trade group and is not one: %j',
    (lookalike) => {
      expect(isSpotAccount({ permissions: [lookalike], accountType: 'SPOT' })).toBe(false);
    },
  );

  it('is one that writes spot in another case: the names are Binance’s, compared exactly', () => {
    expect(isSpotAccount({ permissions: ['spot'], accountType: 'SPOT' })).toBe(false);
  });
});
