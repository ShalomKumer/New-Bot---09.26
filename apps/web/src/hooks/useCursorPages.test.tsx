import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useCursorPages, type CursorPage } from './useCursorPages.js';

interface Row {
  readonly id: string;
}

const rows = (...ids: string[]): Row[] => ids.map((id) => ({ id }));
const page = (
  ids: string[],
  nextCursor: string | null = null,
  head: string | null = 'first',
): CursorPage<Row, string | null> => ({ rows: rows(...ids), nextCursor, head });

/** A promise the test settles by hand, so an answer can come late. */
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
};

describe('useCursorPages', () => {
  it('reads the first page without a cursor and keeps what only it carries', async () => {
    const read = vi.fn().mockResolvedValue(page(['a', 'b'], 'next-1', 'counters'));
    const { result } = renderHook(() => useCursorPages(read));

    expect(result.current.load.status).toBe('loading');
    await waitFor(() => expect(result.current.load.status).toBe('ready'));

    expect(read).toHaveBeenCalledWith();
    expect(result.current.load).toMatchObject({
      status: 'ready',
      head: 'counters',
      nextCursor: 'next-1',
      more: { status: 'idle' },
      focusRowId: null,
    });
  });

  it('adds the next page after the rows shown, leaves the head as it was and drops a row it already has', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(page(['a', 'b'], 'next-1', 'counters'))
      .mockResolvedValueOnce(page(['b', 'c'], 'next-2', null));
    const { result } = renderHook(() => useCursorPages(read));
    await waitFor(() => expect(result.current.load.status).toBe('ready'));

    await act(async () => {
      result.current.loadMore();
    });

    expect(read).toHaveBeenLastCalledWith('next-1');
    const load = result.current.load;
    if (load.status !== 'ready') throw new Error('expected a ready list');
    expect(load.rows.map((row) => row.id)).toEqual(['a', 'b', 'c']);
    expect(load.head).toBe('counters');
    expect(load.nextCursor).toBe('next-2');
    expect(load.focusRowId).toBeNull();
  });

  it('owes the focus to the first row the last page added, until the page says it has moved it', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 'next-1'))
      .mockResolvedValueOnce(page(['b', 'c'], null, null));
    const { result } = renderHook(() => useCursorPages(read));
    await waitFor(() => expect(result.current.load.status).toBe('ready'));

    await act(async () => {
      result.current.loadMore();
    });
    expect(result.current.load).toMatchObject({ focusRowId: 'b', nextCursor: null });

    act(() => {
      result.current.focusDone();
    });
    expect(result.current.load).toMatchObject({ focusRowId: null });
  });

  it('swallows a press while a page is on its way, and on the last page', async () => {
    const later = deferred<CursorPage<Row, string | null>>();
    const read = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 'next-1'))
      .mockReturnValueOnce(later.promise);
    const { result } = renderHook(() => useCursorPages(read));
    await waitFor(() => expect(result.current.load.status).toBe('ready'));

    act(() => {
      result.current.loadMore();
    });
    act(() => {
      result.current.loadMore();
    });
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.load).toMatchObject({ more: { status: 'loading' } });

    await act(async () => {
      later.resolve(page(['b'], null, null));
      await later.promise;
    });
    act(() => {
      result.current.loadMore();
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps the rows shown when a later page fails, and tries again on the next press', async () => {
    const failure = new Error('later page');
    const read = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 'next-1'))
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(page(['b'], null, null));
    const { result } = renderHook(() => useCursorPages(read));
    await waitFor(() => expect(result.current.load.status).toBe('ready'));

    await act(async () => {
      result.current.loadMore();
    });
    expect(result.current.load).toMatchObject({
      status: 'ready',
      rows: rows('a'),
      more: { status: 'failed', error: failure },
    });

    await act(async () => {
      result.current.loadMore();
    });
    expect(result.current.load).toMatchObject({ rows: rows('a', 'b'), more: { status: 'idle' } });
  });

  it('fails when the first page cannot be read, and a retry reads it again from the loading state', async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(page(['a']));
    const { result } = renderHook(() => useCursorPages(read));
    await waitFor(() => expect(result.current.load.status).toBe('failed'));

    act(() => {
      result.current.retry();
    });
    expect(result.current.load.status).toBe('loading');
    await waitFor(() => expect(result.current.load.status).toBe('ready'));
  });

  it('drops an answer that comes back after the list moved to another source, so its rows never stand under the other', async () => {
    const slow = deferred<CursorPage<Row, string | null>>();
    const readA = vi.fn().mockReturnValue(slow.promise);
    const readB = vi.fn().mockResolvedValue(page(['from-b'], null, 'b'));
    const { result, rerender } = renderHook(({ read }) => useCursorPages(read), {
      initialProps: { read: readA },
    });

    rerender({ read: readB });
    await waitFor(() => expect(result.current.load.status).toBe('ready'));
    await act(async () => {
      slow.resolve(page(['from-a'], null, 'a'));
      await slow.promise;
    });

    expect(result.current.load).toMatchObject({ head: 'b', rows: rows('from-b') });
  });
});
