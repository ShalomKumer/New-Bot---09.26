import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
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

  it('while loading: unavailable, busy, label still visible, clicks ignored', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        שלח
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'שלח' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');

    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is not busy when merely disabled, and still ignores clicks', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        שלח
      </Button>,
    );

    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toHaveAttribute('aria-busy');

    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is not marked unavailable when it is neither loading nor disabled', () => {
    render(<Button>שלח</Button>);

    expect(screen.getByRole('button')).not.toHaveAttribute('aria-disabled');
  });

  it('is never the `disabled` attribute: it stays focusable, so a keyboard user is not dropped', async () => {
    render(<Button loading>שלח</Button>);

    const button = screen.getByRole('button');
    expect(button).not.toHaveAttribute('disabled');
    await userEvent.tab();
    expect(button).toHaveFocus();
  });

  it('keeps focus when it turns busy under the keyboard user', async () => {
    const Harness = () => {
      const [loading, setLoading] = useState(false);
      return (
        <Button loading={loading} onClick={() => setLoading(true)}>
          שלח
        </Button>
      );
    };
    render(<Harness />);

    await userEvent.tab();
    await userEvent.keyboard('{Enter}');

    const button = screen.getByRole('button', { name: 'שלח' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveFocus();
  });

  describe('inside a form', () => {
    const renderForm = (onSubmit: () => void, loading: boolean) =>
      render(
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <input aria-label="שם" />
          <Button type="submit" loading={loading}>
            שלח
          </Button>
        </form>,
      );

    it('submits when available, by click and by Enter in a field', async () => {
      const onSubmit = vi.fn();
      renderForm(onSubmit, false);

      await userEvent.click(screen.getByRole('button', { name: 'שלח' }));
      await userEvent.type(screen.getByLabelText('שם'), 'x{Enter}');

      expect(onSubmit).toHaveBeenCalledTimes(2);
    });

    it('does not submit a second time while loading - not by click, not by Enter in a field', async () => {
      const onSubmit = vi.fn();
      renderForm(onSubmit, true);

      await userEvent.click(screen.getByRole('button', { name: 'שלח' }));
      await userEvent.type(screen.getByLabelText('שם'), 'x{Enter}');

      expect(onSubmit).not.toHaveBeenCalled();
    });
  });
});
