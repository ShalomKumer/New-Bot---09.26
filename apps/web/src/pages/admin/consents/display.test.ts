import { describe, expect, it } from 'vitest';
import { share } from './display.js';

describe('share', () => {
  it('is a whole percent', () => {
    expect(share(1, 2)).toBe('50%');
    expect(share(0, 7)).toBe('0%');
    expect(share(7, 7)).toBe('100%');
  });

  it('rounds down, so 100% means everyone and 0% means nobody', () => {
    expect(share(995, 1000)).toBe('99%');
    expect(share(999, 1000)).toBe('99%');
    expect(share(1, 1000)).toBe('0%');
  });

  it('is a dash when there is nobody to take a share of', () => {
    expect(share(0, 0)).toBe('—');
    expect(share(3, 0)).toBe('—');
  });
});
