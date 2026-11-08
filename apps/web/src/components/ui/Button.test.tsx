/// <reference types="node" />
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

  describe('hover and pressed looks', () => {
    // jsdom does no CSS, so the classes are all there is to pin. Dimming a primary button with
    // opacity blends its fill toward the page and drops the label under WCAG AA (docs/design.md).
    it('the primary swaps its fill for the hover and pressed tokens, never an opacity', () => {
      render(<Button>שלח</Button>);

      const classes = screen.getByRole('button').className.split(/\s+/);
      expect(classes).toContain('hover:bg-accent-hover');
      expect(classes).toContain('active:bg-accent-active');
      // Any prefix counts (`md:hover:opacity-90` dims it just the same) - and so does a see-through
      // fill (`hover:bg-accent/90`), which blends toward the page in the same way.
      expect(classes.filter((c) => /(hover|active):(opacity-|bg-[\w-]+\/)/.test(c))).toEqual([]);
    });

    // A fill class naming a token that globals.css does not define compiles to nothing: the button
    // would get no hover or pressed fill at all, and the string checks above would stay green.
    it.each(['primary', 'secondary'] as const)(
      'every fill the %s variant paints with is a token defined in both themes',
      (variant) => {
        render(<Button variant={variant}>שלח</Button>);

        const css = readFileSync(join(__dirname, '../../styles/globals.css'), 'utf-8');
        const light = css.slice(0, css.search(/^\.dark\s*\{/m));
        const dark = css.slice(css.search(/^\.dark\s*\{/m));
        const fills = screen
          .getByRole('button')
          .className.split(/\s+/)
          .map((c) => /(?:^|:)bg-([a-z][\w-]*)$/.exec(c)?.[1])
          .filter((t): t is string => t !== undefined && t !== 'transparent');

        expect(fills.length).toBeGreaterThan(0);
        for (const fill of fills) {
          const declared = new RegExp(`--color-${fill}:\\s*#`);
          expect(light, `light --color-${fill}`).toMatch(declared);
          expect(dark, `dark --color-${fill}`).toMatch(declared);
        }
      },
    );

    it('an unavailable primary pins its fill and opacity above its hover and pressed looks', () => {
      render(<Button disabled>שלח</Button>);

      const classes = screen.getByRole('button').className.split(/\s+/);
      expect(classes).toContain('aria-disabled:opacity-50');
      expect(classes).toContain('aria-disabled:hover:bg-accent');
      expect(classes).toContain('aria-disabled:active:bg-accent');
    });

    it('an unavailable secondary pins its opacity above its pressed look', () => {
      render(
        <Button variant="secondary" disabled>
          שלח
        </Button>,
      );

      const classes = screen.getByRole('button').className.split(/\s+/);
      expect(classes).toContain('aria-disabled:opacity-50');
      expect(classes).toContain('aria-disabled:hover:opacity-50');
      expect(classes).toContain('aria-disabled:active:opacity-50');
    });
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
