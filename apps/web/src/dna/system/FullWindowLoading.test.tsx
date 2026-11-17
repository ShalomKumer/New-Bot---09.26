import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FullWindowLoading } from './FullWindowLoading.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const or = () => document.querySelector('[data-or="peek"]');

describe('FullWindowLoading (docs/design/system-pages.md, round 2 and rule 5)', () => {
  it('shows nothing for the first 400 ms, so that a quick check does not flash a screen', () => {
    const { container } = render(<FullWindowLoading />);

    act(() => vi.advanceTimersByTime(399));

    expect(or()).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(container).not.toHaveTextContent('טוען');
  });

  it('keeps its status region from the first frame, empty, so that the words are a change a screen reader announces', () => {
    render(<FullWindowLoading />);

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => vi.advanceTimersByTime(400));

    expect(screen.getByRole('status')).toHaveTextContent('טוען');
  });

  it('then shows Or thinking over a small card with the icon and the word', () => {
    const { container } = render(<FullWindowLoading />);

    act(() => vi.advanceTimersByTime(400));

    expect(or()).toHaveAttribute('data-mood', 'thinking');
    expect(or()?.querySelectorAll('.or-thought circle')).toHaveLength(3);
    expect(container.querySelector('svg.animate-spin')).not.toBeNull();
    expect(container.querySelector('[data-look="dna"]')).not.toBeNull();
  });

  it('is a status region and not a page: no heading, no banner, no main of its own', () => {
    render(<FullWindowLoading />);
    act(() => vi.advanceTimersByTime(400));

    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryByRole('main')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says it is taking long after eight seconds and offers a refresh in the secondary button', () => {
    const onRefresh = vi.fn();
    render(<FullWindowLoading onRefresh={onRefresh} />);

    act(() => vi.advanceTimersByTime(8000));

    expect(screen.getByRole('status')).toHaveTextContent('זה לוקח יותר מהרגיל.');
    const refresh = screen.getByRole('button', { name: 'רענון' });
    expect(refresh).toHaveClass('border-line-strong');
    expect(refresh).not.toHaveClass('bg-cta');
    fireEvent.click(refresh);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('has no refresh before it takes long, and no button is ever disabled', () => {
    const { container } = render(<FullWindowLoading />);

    act(() => vi.advanceTimersByTime(7999));
    expect(screen.queryByRole('button')).toBeNull();

    act(() => vi.advanceTimersByTime(1));
    expect(container.querySelector('[disabled]')).toBeNull();
  });

  it('leaves no focusable element inside anything hidden from assistive technology', () => {
    const { container } = render(<FullWindowLoading />);
    act(() => vi.advanceTimersByTime(8000));

    for (const hidden of container.querySelectorAll('[aria-hidden="true"]')) {
      expect(hidden.querySelector('button, a, input, [tabindex]')).toBeNull();
    }
  });

  it('clears its timers when it goes', () => {
    const { unmount } = render(<FullWindowLoading />);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
