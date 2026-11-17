import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadingState } from './LoadingState.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const status = () => screen.getByRole('status');

describe('LoadingState (docs/design/system-pages.md, round 2 and rule 5)', () => {
  it('has its status region on the page before its words, so a screen reader announces them when they come', () => {
    render(<LoadingState />);

    expect(status()).toBeInTheDocument();
    expect(status().textContent).toBe('');

    act(() => vi.advanceTimersByTime(0));

    expect(status()).toHaveTextContent('טוען');
  });

  it('shows the turning icon and the word, and says the words once: what is seen is hidden from assistive technology', () => {
    const { container } = render(<LoadingState />);
    act(() => vi.advanceTimersByTime(0));

    const seen = container.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(seen).toHaveTextContent('טוען');
    expect(seen.querySelector('svg')).toHaveClass('animate-spin');
    expect(screen.getAllByText('טוען', { exact: false }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('has no character: these are pages of money and of the operator', () => {
    const { container } = render(<LoadingState />);

    expect(container.querySelector('[data-or]')).toBeNull();
  });

  it('says nothing about taking long, and offers no refresh, before eight seconds', () => {
    render(<LoadingState />);

    act(() => vi.advanceTimersByTime(7999));

    expect(status()).not.toHaveTextContent('לוקח');
    expect(screen.queryByRole('button', { name: 'רענון' })).toBeNull();
  });

  it('says so after eight seconds, in the same region, and offers a refresh', () => {
    const onRefresh = vi.fn();
    render(<LoadingState onRefresh={onRefresh} />);

    act(() => vi.advanceTimersByTime(8000));

    expect(status()).toHaveTextContent('טוען. זה לוקח יותר מהרגיל.');
    fireEvent.click(screen.getByRole('button', { name: 'רענון' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('makes the refresh a real button, never a disabled one', () => {
    const { container } = render(<LoadingState onRefresh={() => undefined} />);

    act(() => vi.advanceTimersByTime(8000));

    expect(container.querySelector('[disabled]')).toBeNull();
    expect(screen.getByRole('button', { name: 'רענון' })).not.toHaveAttribute('disabled');
  });

  it('is not an alert: loading is not an error, so it does not interrupt', () => {
    render(<LoadingState />);
    act(() => vi.advanceTimersByTime(8000));

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('clears its timers when it goes', () => {
    const { unmount } = render(<LoadingState />);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
