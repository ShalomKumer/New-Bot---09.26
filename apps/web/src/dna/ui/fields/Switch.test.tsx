import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './Switch.js';

describe('Switch (the DNA)', () => {
  it('is a switch that reports its state through aria-checked, not through its name', () => {
    const { rerender } = render(
      <Switch aria-label="הבוט שלי" checked={false} onCheckedChange={vi.fn()} />,
    );

    expect(screen.getByRole('switch', { name: 'הבוט שלי' })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    rerender(<Switch aria-label="הבוט שלי" checked onCheckedChange={vi.fn()} />);
    expect(screen.getByRole('switch', { name: 'הבוט שלי' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('asks for the opposite of its current state when pressed', async () => {
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <Switch aria-label="x" checked={false} onCheckedChange={onCheckedChange} />,
    );

    await userEvent.click(screen.getByRole('switch'));
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);

    rerender(<Switch aria-label="x" checked onCheckedChange={onCheckedChange} />);
    await userEvent.click(screen.getByRole('switch'));
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
  });

  it('is operated from the keyboard with Space and Enter', async () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="x" checked={false} onCheckedChange={onCheckedChange} />);

    await userEvent.tab();
    expect(screen.getByRole('switch')).toHaveFocus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{Enter}');

    expect(onCheckedChange).toHaveBeenCalledTimes(2);
  });

  it('when blocked: stays reachable and announced as disabled, but does nothing', async () => {
    const onCheckedChange = vi.fn();
    render(
      <>
        <p id="why">לא ניתן להפעיל</p>
        <Switch
          aria-label="x"
          aria-describedby="why"
          checked={false}
          blocked
          onCheckedChange={onCheckedChange}
        />
      </>,
    );
    const control = screen.getByRole('switch');

    expect(control).toHaveAttribute('aria-disabled', 'true');
    expect(control).not.toBeDisabled();
    expect(control).toHaveAccessibleDescription('לא ניתן להפעיל');

    await userEvent.tab();
    expect(control).toHaveFocus();
    await userEvent.keyboard(' ');
    await userEvent.click(control);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it('ignores presses while an update is in flight', async () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="x" checked={false} busy onCheckedChange={onCheckedChange} />);

    await userEvent.click(screen.getByRole('switch'));

    expect(screen.getByRole('switch')).toHaveAttribute('aria-busy', 'true');
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it('is never a submit button', () => {
    render(<Switch aria-label="x" checked onCheckedChange={vi.fn()} />);

    expect(screen.getByRole('switch')).toHaveAttribute('type', 'button');
  });

  describe('the look (jsdom does no CSS, so the classes are what there is to pin)', () => {
    it('has a 44 px target', () => {
      render(<Switch aria-label="x" checked onCheckedChange={vi.fn()} />);

      expect(screen.getByRole('switch')).toHaveClass('h-11');
    });

    it('is the brand green with a thumb of its label colour when on, and a line-strong edge on a quiet track when off', () => {
      const { container, rerender } = render(
        <Switch aria-label="x" checked onCheckedChange={vi.fn()} />,
      );
      const track = () => container.querySelector('span[aria-hidden="true"]');
      const thumb = () => track()?.firstElementChild;

      expect(track()).toHaveClass('justify-end', 'border-brand', 'bg-brand');
      expect(thumb()).toHaveClass('bg-on-brand');

      rerender(<Switch aria-label="x" checked={false} onCheckedChange={vi.fn()} />);
      expect(track()).toHaveClass('justify-start', 'border-line-strong', 'bg-surface-2');
      expect(thumb()).toHaveClass('bg-muted');
    });

    // In Windows' forced-colours mode every fill is replaced; a thumb that is only a fill would vanish and the state with it.
    it('gives the thumb a transparent border, so it is drawn in forced-colours mode', () => {
      const { container } = render(<Switch aria-label="x" checked onCheckedChange={vi.fn()} />);

      expect(container.querySelector('span[aria-hidden="true"]')?.firstElementChild).toHaveClass(
        'border-2',
        'border-transparent',
      );
    });

    it('is dimmed and shows the refusal cursor while blocked or busy', () => {
      const { rerender } = render(<Switch aria-label="x" checked onCheckedChange={vi.fn()} />);
      expect(screen.getByRole('switch')).toHaveClass('cursor-pointer');

      rerender(<Switch aria-label="x" checked blocked onCheckedChange={vi.fn()} />);
      expect(screen.getByRole('switch')).toHaveClass('cursor-not-allowed', 'opacity-60');
    });
  });
});
