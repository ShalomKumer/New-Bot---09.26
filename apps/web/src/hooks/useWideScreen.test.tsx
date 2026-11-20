import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWideScreen, WIDE_SCREEN_MIN_PX } from './useWideScreen.js';

const Probe = () => <p>{useWideScreen() ? 'wide' : 'narrow'}</p>;

/** A browser that knows its width and tells the listeners when it changes. */
const stubWidth = (start: number) => {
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

afterEach(() => vi.unstubAllGlobals());

describe('useWideScreen', () => {
  it('is narrow where the browser cannot tell the width (the tests, an old browser)', () => {
    render(<Probe />);

    expect(screen.getByText('narrow')).toBeVisible();
  });

  it('is wide at 900 px and narrow at 899, from the very first render', () => {
    stubWidth(900);
    const wide = render(<Probe />);
    expect(screen.getByText('wide')).toBeVisible();
    wide.unmount();

    stubWidth(899);
    render(<Probe />);
    expect(screen.getByText('narrow')).toBeVisible();
  });

  it('follows the window across the width, both ways, and stops listening when it goes', () => {
    const browser = stubWidth(1200);
    const view = render(<Probe />);
    expect(screen.getByText('wide')).toBeVisible();

    browser.resize(500);
    expect(screen.getByText('narrow')).toBeVisible();
    browser.resize(1000);
    expect(screen.getByText('wide')).toBeVisible();

    view.unmount();
    expect(browser.listening()).toBe(0);
  });
});
