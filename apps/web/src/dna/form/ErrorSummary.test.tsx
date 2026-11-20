import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorSummary } from './ErrorSummary.js';

const ITEMS = [
  { field: 'title:s1', text: 'שלב 1: חסרה כותרת' },
  { field: 'text:b1', text: 'שלב 1, פריט 1: הפסקה ריקה' },
];

describe('ErrorSummary (the DNA, docs/design/trading.md rule 4)', () => {
  it('is a heading with a list of links, one for each problem', () => {
    render(
      <ErrorSummary
        title="יש לתקן לפני השמירה:"
        items={ITEMS}
        onJump={() => undefined}
        headingRef={createRef<HTMLHeadingElement>()}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'יש לתקן לפני השמירה:' })).toBeVisible();
    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'שלב 1: חסרה כותרת',
      'שלב 1, פריט 1: הפסקה ריקה',
    ]);
  });

  it('is an h3 where it sits inside a section, so the headings of the page stay in order', () => {
    render(
      <ErrorSummary
        title="יש לתקן לפני השמירה:"
        items={ITEMS}
        onJump={() => undefined}
        headingRef={createRef<HTMLHeadingElement>()}
        level={3}
      />,
    );

    expect(screen.getByRole('heading', { level: 3, name: 'יש לתקן לפני השמירה:' })).toBeVisible();
  });

  it('hands back the field of the link that was pressed, and does not navigate', async () => {
    const onJump = vi.fn();
    render(
      <ErrorSummary
        title="יש לתקן לפני השמירה:"
        items={ITEMS}
        onJump={onJump}
        headingRef={createRef<HTMLHeadingElement>()}
      />,
    );

    await userEvent.click(screen.getByRole('link', { name: 'שלב 1, פריט 1: הפסקה ריקה' }));

    expect(onJump).toHaveBeenCalledWith('text:b1');
    expect(window.location.hash).toBe('');
  });

  it('is reached by the keyboard: Enter on a link jumps', async () => {
    const onJump = vi.fn();
    render(
      <ErrorSummary
        title="יש לתקן לפני השמירה:"
        items={ITEMS}
        onJump={onJump}
        headingRef={createRef<HTMLHeadingElement>()}
      />,
    );

    await userEvent.tab();
    await userEvent.keyboard('{Enter}');

    expect(onJump).toHaveBeenCalledWith('title:s1');
  });

  it('has a heading that can take the focus, and says nothing of its own as an alert (the page moves the focus)', () => {
    const headingRef = createRef<HTMLHeadingElement>();
    render(
      <ErrorSummary
        title="יש לתקן לפני השמירה:"
        items={ITEMS}
        onJump={() => undefined}
        headingRef={headingRef}
      />,
    );

    headingRef.current?.focus();

    expect(screen.getByRole('heading', { name: 'יש לתקן לפני השמירה:' })).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
