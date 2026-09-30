import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TextButton } from './TextButton.js';

describe('TextButton', () => {
  it('is a plain button by default, never an accidental submit', () => {
    render(<TextButton>מחיקה</TextButton>);

    expect(screen.getByRole('button', { name: 'מחיקה' })).toHaveAttribute('type', 'button');
  });

  it('calls onClick, and not while disabled', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<TextButton onClick={onClick}>שינוי שם</TextButton>);

    await userEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledOnce();

    rerender(
      <TextButton onClick={onClick} disabled>
        שינוי שם
      </TextButton>,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('is keyboard operable', async () => {
    const onClick = vi.fn();
    render(<TextButton onClick={onClick}>שינוי שם</TextButton>);

    await userEvent.tab();
    await userEvent.keyboard('{Enter}');

    expect(onClick).toHaveBeenCalledOnce();
  });
});
