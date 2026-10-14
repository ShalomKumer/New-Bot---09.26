import { describe, expect, it } from 'vitest';
import { accountsCount, share } from './display.js';

describe('share', () => {
  it('is a whole percent', () => {
    expect(share(1, 2)).toBe('50%');
    expect(share(0, 7)).toBe('0%');
    expect(share(7, 7)).toBe('100%');
  });

  it('rounds down, so 100% means everyone', () => {
    expect(share(995, 1000)).toBe('99%');
    expect(share(999, 1000)).toBe('99%');
  });

  it('says "<1%" for somebody, and 0% only for nobody', () => {
    expect(share(1, 1000)).toBe('<1%');
    expect(share(9, 1000)).toBe('<1%');
    expect(share(10, 1000)).toBe('1%');
    expect(share(0, 1000)).toBe('0%');
  });

  it('is a dash when there is nobody to take a share of', () => {
    expect(share(0, 0)).toBe('—');
    expect(share(3, 0)).toBe('—');
  });
});

describe('accountsCount', () => {
  it('says one account, and counts the rest', () => {
    expect(accountsCount(1)).toBe('חשבון אחד');
    expect(accountsCount(0)).toBe('0 חשבונות');
    expect(accountsCount(2)).toBe('2 חשבונות');
    expect(accountsCount(1234)).toBe('1234 חשבונות');
  });
});
