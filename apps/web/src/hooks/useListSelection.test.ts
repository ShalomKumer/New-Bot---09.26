import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useListSelection } from './useListSelection.js';

describe('useListSelection', () => {
  it('shows the first record until one is chosen, and nothing for an empty list', () => {
    expect(renderHook(() => useListSelection(['a', 'b'])).result.current.selectedId).toBe('a');
    expect(renderHook(() => useListSelection([])).result.current.selectedId).toBeNull();
  });

  it('shows the record that was chosen', () => {
    const { result } = renderHook(() => useListSelection(['a', 'b', 'c']));

    act(() => result.current.select('c'));

    expect(result.current.selectedId).toBe('c');
  });

  it('falls back to the first record when the chosen one leaves the list, never to an empty panel', () => {
    const { result, rerender } = renderHook(({ ids }) => useListSelection(ids), {
      initialProps: { ids: ['a', 'b', 'c'] },
    });
    act(() => result.current.select('b'));

    rerender({ ids: ['a', 'c'] });
    expect(result.current.selectedId).toBe('a');

    rerender({ ids: [] });
    expect(result.current.selectedId).toBeNull();
  });

  it('keeps a chosen record that a new list still holds - even when it is not the first - and picks it up again if it comes back', () => {
    const { result, rerender } = renderHook(({ ids }) => useListSelection(ids), {
      initialProps: { ids: ['a', 'b', 'c'] },
    });
    act(() => result.current.select('c'));

    rerender({ ids: ['a', 'c', 'd'] });
    expect(result.current.selectedId).toBe('c');

    rerender({ ids: ['a', 'd'] });
    expect(result.current.selectedId).toBe('a');

    rerender({ ids: ['a', 'd', 'c'] });
    expect(result.current.selectedId).toBe('c');
  });

  it('can be told to choose the record that took the place of a removed one', () => {
    const { result, rerender } = renderHook(({ ids }) => useListSelection(ids), {
      initialProps: { ids: ['a', 'b', 'c'] },
    });
    act(() => result.current.select('b'));

    act(() => result.current.select('c'));
    rerender({ ids: ['a', 'c'] });

    // 'c' is the one chosen, and not 'a', which the removal alone would have fallen back to.
    expect(result.current.selectedId).toBe('c');
  });
});
