import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EmailOption } from './EmailOption.js';

describe('EmailOption (the DNA)', () => {
  it('shows only an outline button, with the form not in the page, until it is pressed', () => {
    render(
      <EmailOption>
        <input aria-label="אימייל" />
      </EmailOption>,
    );

    const button = screen.getByRole('button', { name: 'המשך עם אימייל' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveClass('border-line-strong', 'w-full');
    expect(button).not.toHaveClass('bg-cta');
    expect(screen.queryByLabelText('אימייל')).not.toBeInTheDocument();
  });

  it('opens the form in its place, and tells the page, so Or can hop', async () => {
    const onOpen = vi.fn();
    render(
      <EmailOption onOpen={onOpen}>
        <input aria-label="אימייל" autoFocus />
      </EmailOption>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'המשך עם אימייל' }));

    expect(screen.getByLabelText('אימייל')).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'המשך עם אימייל' })).not.toBeInTheDocument();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('is open from the start for a page that comes back to the form with what was typed, and does not say "opened"', () => {
    const onOpen = vi.fn();
    render(
      <EmailOption defaultOpen onOpen={onOpen}>
        <input aria-label="אימייל" />
      </EmailOption>,
    );

    expect(screen.getByLabelText('אימייל')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'המשך עם אימייל' })).not.toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  });
});
