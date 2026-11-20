import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubScreenWidth } from '../test/stubScreenWidth.js';
import { useWideScreen } from './useWideScreen.js';

const Probe = () => <p>{useWideScreen() ? 'wide' : 'narrow'}</p>;

afterEach(() => vi.unstubAllGlobals());

describe('useWideScreen', () => {
  it('is narrow where the browser cannot tell the width (the tests, an old browser)', () => {
    render(<Probe />);

    expect(screen.getByText('narrow')).toBeVisible();
  });

  it('is wide at 900 px and narrow at 899, from the very first render', () => {
    stubScreenWidth(900);
    const wide = render(<Probe />);
    expect(screen.getByText('wide')).toBeVisible();
    wide.unmount();

    stubScreenWidth(899);
    render(<Probe />);
    expect(screen.getByText('narrow')).toBeVisible();
  });

  it('follows the window across the width, both ways, and stops listening when it goes', () => {
    const browser = stubScreenWidth(1200);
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
