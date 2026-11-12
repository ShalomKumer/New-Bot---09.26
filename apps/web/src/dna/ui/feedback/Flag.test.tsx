import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlayerPauseIcon } from '../../icons/icons.js';
import { Flag, type FlagKind } from './Flag.js';

const edge = (kind: FlagKind) => {
  const { container } = render(<Flag kind={kind}>מצב</Flag>);
  return container.firstElementChild as HTMLElement;
};

describe('Flag (rule 20 of docs/design.md)', () => {
  it('says its state in words', () => {
    render(<Flag kind="ok">פעיל</Flag>);

    expect(screen.getByText('פעיל')).toBeVisible();
  });

  it.each([
    ['ok', 'border-brand', 'border-[1.5px]', true],
    ['notice', 'border-ink', 'border-2', true],
    ['problem', 'border-down', 'border-[1.5px]', true],
    ['quiet', 'border-line-strong', 'border', false],
  ] as const)('%s: an edge by its kind%s', (kind, colour, width, hasIcon) => {
    const flag = edge(kind);

    expect(flag).toHaveClass(colour, width, 'rounded-full', 'text-ink');
    expect(Boolean(flag.querySelector('svg'))).toBe(hasIcon);
  });

  it('is never only an edge: every flag has words, and an icon is hidden from assistive technology', () => {
    for (const kind of ['ok', 'notice', 'problem', 'quiet'] as const) {
      const flag = edge(kind);

      expect(flag.textContent).toBe('מצב');
      for (const icon of flag.querySelectorAll('svg'))
        expect(icon).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('keeps the brand green for in order, never the green of a gain, and never marks a state with the orange', () => {
    for (const kind of ['ok', 'notice', 'problem', 'quiet'] as const) {
      const html = edge(kind).outerHTML;

      expect(html).not.toMatch(/\b(border|text|bg)-(up|cta)\b/);
    }
  });

  it('takes an icon of its own for a quiet fact that has one (a paused bot)', () => {
    const { container } = render(
      <Flag kind="quiet" icon={<PlayerPauseIcon />}>
        מושהה
      </Flag>,
    );

    expect(container.querySelectorAll('svg')).toHaveLength(1);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('is a plain inline element, not a control: nothing to press or to focus', () => {
    const flag = edge('ok');

    expect(flag.tagName).toBe('SPAN');
    expect(flag).not.toHaveAttribute('tabindex');
    expect(flag).not.toHaveAttribute('role');
  });
});
