import { act } from '@testing-library/react';
import { vi } from 'vitest';
import { WIDE_SCREEN_MIN_PX } from '../hooks/useWideScreen.js';

/**
 * A browser that knows its width and tells the listeners when it changes (jsdom has no `matchMedia`, so a test that wants the wide layout
 * of a list with a panel stubs one). Undo it with `vi.unstubAllGlobals()` after the test.
 */
export const stubScreenWidth = (start: number) => {
  let width = start;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return (
        query === `(min-width: ${String(WIDE_SCREEN_MIN_PX)}px)` && width >= WIDE_SCREEN_MIN_PX
      );
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    resize: (next: number) => {
      width = next;
      act(() => listeners.forEach((listener) => listener()));
    },
    listening: () => listeners.size,
  };
};
