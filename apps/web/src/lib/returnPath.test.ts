import { describe, expect, it } from 'vitest';
import { returnPathOf } from './returnPath.js';

describe('returnPathOf', () => {
  it('reads the path and query saved by RequireAuth', () => {
    expect(returnPathOf({ from: { pathname: '/verify-email', search: '?token=x' } })).toBe(
      '/verify-email?token=x',
    );
  });

  it('ignores missing, foreign or non-local state', () => {
    expect(returnPathOf(null)).toBeUndefined();
    expect(returnPathOf(undefined)).toBeUndefined();
    expect(returnPathOf({})).toBeUndefined();
    expect(returnPathOf({ from: { pathname: 'https://evil.test', search: '' } })).toBeUndefined();
    expect(returnPathOf({ from: { pathname: '//evil.test', search: '' } })).toBeUndefined();
  });
});
