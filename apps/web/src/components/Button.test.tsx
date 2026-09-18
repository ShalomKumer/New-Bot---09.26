import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button.js';

describe('Button', () => {
  it('is a plain button by default, never an accidental submit', () => {
    render(<Button>שלח</Button>);

    expect(screen.getByRole('button', { name: 'שלח' })).toHaveAttribute('type', 'button');
  });

  it('can submit a form when asked to', () => {
    render(<Button type="submit">שלח</Button>);

    expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
  });

  it('calls onClick', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>שלח</Button>);

    await userEvent.click(screen.getByRole('button'));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it('while loading: disabled, busy, label still visible, clicks ignored', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        שלח
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'שלח' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');

    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is not busy when merely disabled', () => {
    render(<Button disabled>שלח</Button>);

    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute('aria-busy');
  });
});
