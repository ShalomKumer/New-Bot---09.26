import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button.js';
import { buttonClassName, type ButtonVariant } from './buttonStyles.js';

const classesOf = (element: HTMLElement): string[] => element.className.split(/\s+/);

describe('Button (the DNA)', () => {
  it('is a plain button by default, never an accidental submit', () => {
    render(<Button>שלח</Button>);

    expect(screen.getByRole('button', { name: 'שלח' })).toHaveAttribute('type', 'button');
  });

  it('can submit a form when asked to', () => {
    render(<Button type="submit">שלח</Button>);

    expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
  });

  it('calls onClick, from the mouse and from the keyboard', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>שלח</Button>);

    // The keyboard first: a click would leave the focus on the button, and Tab would then move it away from the only one.
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await userEvent.click(screen.getByRole('button'));

    expect(onClick).toHaveBeenCalledTimes(3);
  });

  describe('while it works', () => {
    it('is unavailable and busy, keeps its label, shows a turning icon, and ignores clicks', async () => {
      const onClick = vi.fn();
      const { container } = render(
        <Button loading onClick={onClick}>
          שלח
        </Button>,
      );

      const button = screen.getByRole('button', { name: 'שלח' });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAttribute('aria-busy', 'true');
      // The icon is decoration: the label (and aria-busy) say what is happening.
      const icon = container.querySelector('svg');
      expect(icon).toHaveAttribute('aria-hidden', 'true');
      expect(icon).toHaveClass('animate-spin');

      await userEvent.click(button);
      expect(onClick).not.toHaveBeenCalled();
    });

    it('does not submit the form a second time when Enter is pressed again in a field', async () => {
      const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <input aria-label="שם" />
          <Button type="submit" loading>
            שלח
          </Button>
        </form>,
      );

      await userEvent.click(screen.getByRole('button'));

      expect(onSubmit).not.toHaveBeenCalled();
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
    expect(button).not.toHaveAttribute('disabled');

    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is not marked unavailable when it is neither loading nor disabled', () => {
    render(<Button>שלח</Button>);

    expect(screen.getByRole('button')).not.toHaveAttribute('aria-disabled');
  });

  it('shows the pointer, the wait cursor while busy, and the refusal cursor when only disabled', () => {
    const { rerender } = render(<Button>שלח</Button>);
    expect(screen.getByRole('button')).toHaveClass('cursor-pointer');

    rerender(<Button loading>שלח</Button>);
    expect(screen.getByRole('button')).toHaveClass('cursor-progress');

    rerender(<Button disabled>שלח</Button>);
    expect(screen.getByRole('button')).toHaveClass('cursor-not-allowed');
  });

  describe('the looks (jsdom does no CSS, so the classes are what there is to pin)', () => {
    it('the orange stands on a 3 px shelf, rises on hover, sinks when pressed and stays sunk while unavailable', () => {
      render(<Button>שלח</Button>);

      const classes = classesOf(screen.getByRole('button'));
      expect(classes).toContain('bg-cta');
      expect(classes).toContain('text-on-cta');
      expect(classes).toContain('shadow-[0_3px_0_var(--color-cta-press)]');
      expect(classes).toContain('hover:shadow-[0_4px_0_var(--color-cta-press)]');
      expect(classes).toContain('active:translate-y-0.5');
      expect(classes).toContain('active:shadow-[0_1px_0_var(--color-cta-press)]');
      expect(classes).toContain('aria-disabled:translate-y-0.5');
      // A hover must not lift a button that is unavailable.
      expect(classes).toContain('aria-disabled:hover:translate-y-0.5');
    });

    it('the red button has its own shelf, hover and pressed fills, and a white label', () => {
      render(<Button variant="danger">מחיקת החשבון לצמיתות</Button>);

      const classes = classesOf(screen.getByRole('button'));
      expect(classes).toContain('bg-danger');
      expect(classes).toContain('text-on-danger');
      expect(classes).toContain('shadow-[0_3px_0_var(--color-danger-press)]');
      expect(classes).toContain('hover:bg-danger-hover');
      expect(classes).toContain('active:bg-danger-press');
      // An unavailable red button does not go darker under the pointer.
      expect(classes).toContain('aria-disabled:hover:bg-danger');
    });

    it.each(['primary', 'danger'] as const)(
      'the filled %s never dims its fill with an opacity (it blends the label toward the page)',
      (variant) => {
        render(<Button variant={variant}>שלח</Button>);

        const classes = classesOf(screen.getByRole('button'));
        // Any prefix counts (`md:hover:opacity-90` dims it just the same) - and so does a see-through fill (`hover:bg-cta/90`).
        expect(
          classes.filter((c) => /(hover|active|disabled):(opacity-|bg-[\w-]+\/)/.test(c)),
        ).toEqual([]);
        expect(classes.filter((c) => /^opacity-/.test(c))).toEqual([]);
      },
    );

    it('a filled button has a transparent border, which is its edge in Windows forced-colours mode', () => {
      for (const variant of ['primary', 'danger'] as const) {
        const { unmount } = render(<Button variant={variant}>שלח</Button>);
        const classes = classesOf(screen.getByRole('button'));

        expect(classes).toContain('border');
        expect(classes).toContain('border-transparent');
        unmount();
      }
    });

    it('the outline is thin in line-strong; the thick one, for turning something off, is thicker, in ink, and not red', () => {
      const { rerender } = render(<Button variant="outline">ביטול</Button>);
      expect(classesOf(screen.getByRole('button'))).toEqual(
        expect.arrayContaining([
          'border-[1.5px]',
          'border-line-strong',
          'bg-transparent',
          'text-ink',
        ]),
      );

      rerender(<Button variant="outline-thick">כיבוי הבוט</Button>);
      const thick = classesOf(screen.getByRole('button'));
      expect(thick).toEqual(expect.arrayContaining(['border-2', 'border-ink', 'bg-transparent']));
      expect(thick.filter((c) => /danger/.test(c))).toEqual([]);
    });

    it('is a pill at least 52 px high (a field is 50) that grows with its label, with 16 px semibold text', () => {
      render(<Button>שלח</Button>);

      expect(classesOf(screen.getByRole('button'))).toEqual(
        expect.arrayContaining([
          'rounded-full',
          'min-h-(--h-button)',
          'py-2',
          'text-field',
          'font-semibold',
        ]),
      );
    });

    it('uses no colour of the old look', () => {
      const variants: ButtonVariant[] = ['primary', 'outline', 'outline-thick', 'danger'];
      for (const variant of variants) {
        expect(buttonClassName(variant)).not.toMatch(/accent|ink-muted|surface-secondary/);
      }
    });
  });

  describe('buttonClassName (a link that looks like a button)', () => {
    it('is a 44 px pill with the label size in the compact size, and the page button’s 52 px otherwise', () => {
      const compact = buttonClassName('primary', '', 'compact').split(' ');
      expect(compact).toEqual(expect.arrayContaining(['min-h-11', 'text-label', 'rounded-full']));
      expect(compact).not.toContain('min-h-(--h-button)');
      expect(compact).not.toContain('text-field');

      const regular = buttonClassName('primary').split(' ');
      expect(regular).toEqual(expect.arrayContaining(['min-h-(--h-button)', 'text-field']));
      expect(regular).not.toContain('min-h-11');
    });

    it('is the primary by default and takes a class of its own', () => {
      const classes = buttonClassName(undefined, 'w-full').split(' ');

      expect(classes).toContain('bg-cta');
      expect(classes).toContain('w-full');
    });
  });
});
