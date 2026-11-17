import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAfter } from './useAfter.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useAfter', () => {
  it('is false at first, and true once the delay has passed', () => {
    const { result } = renderHook(() => useAfter(400));
    expect(result.current).toBe(false);

    act(() => vi.advanceTimersByTime(399));
    expect(result.current).toBe(false);

    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it('stays true after that', () => {
    const { result } = renderHook(() => useAfter(100));

    act(() => vi.advanceTimersByTime(5000));

    expect(result.current).toBe(true);
  });

  it('clears its timer when the component goes, so nothing is set on a screen that is gone', () => {
    const { unmount } = renderHook(() => useAfter(400));
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
