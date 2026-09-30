import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './Switch.js';

describe('Switch', () => {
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
});
