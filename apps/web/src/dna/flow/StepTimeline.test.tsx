import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MAX_DOTS, PHONE_DOTS, StepTimeline, stepCaption } from './StepTimeline.js';

const NAMES = ['בחירת בורסה', 'יצירת תת-חשבון', 'יצירת מפתח', 'חיבור המפתח'];

const renderTimeline = (current = 1, extra: object = {}) => {
  const onJump = vi.fn();
  render(
    <StepTimeline
      label="שלבי התחלת המסחר"
      steps={NAMES}
      current={current}
      onJump={onJump}
      {...extra}
    />,
  );
  return onJump;
};

describe('StepTimeline', () => {
  it('is a list of steps named for what it holds, one button each, named in full', () => {
    renderTimeline();

    const nav = screen.getByRole('navigation', { name: 'שלבי התחלת המסחר' });
    expect(within(nav).getAllByRole('listitem')).toHaveLength(4);
    expect(
      within(nav)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'שלב 1 מתוך 4: בחירת בורסה',
      'שלב 2 מתוך 4: יצירת תת-חשבון',
      'שלב 3 מתוך 4: יצירת מפתח',
      'שלב 4 מתוך 4: חיבור המפתח',
    ]);
  });

  it('marks only the step the person is on as the current step', () => {
    renderTimeline(2);

    const current = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-current') === 'step');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName('שלב 3 מתוך 4: יצירת מפתח');
  });

  it('shows a check on what is done and the number on the rest', () => {
    renderTimeline(2);

    const [first, second, third, fourth] = screen.getAllByRole('button');
    expect(first?.querySelector('svg')).not.toBeNull();
    expect(second?.querySelector('svg')).not.toBeNull();
    expect(third?.querySelector('svg')).toBeNull();
    expect(fourth?.textContent).toContain('4');
  });

  it('jumps from every dot, by the mouse and by the keyboard: "I already have a key" is a press on the last one', async () => {
    const onJump = renderTimeline(1);

    await userEvent.click(screen.getByRole('button', { name: /שלב 4 מתוך 4/ }));
    screen.getByRole('button', { name: /שלב 1 מתוך 4/ }).focus();
    await userEvent.keyboard('{Enter}');

    expect(onJump.mock.calls).toEqual([[3], [0]]);
  });

  it('says in words where the person is, for a phone, and keeps the dots', () => {
    renderTimeline(1);

    expect(screen.getByText('שלב 2 מתוך 4 · יצירת תת-חשבון')).toBeInTheDocument();
    expect(stepCaption(0, NAMES)).toBe('שלב 1 מתוך 4 · בחירת בורסה');
  });

  it('holds a step that cannot be used yet with aria-disabled and no jump, and leaves it in the order', async () => {
    const onJump = renderTimeline(1, { isLocked: (index: number) => index === 3 });

    const last = screen.getByRole('button', { name: /שלב 4 מתוך 4/ });
    expect(last).toHaveAttribute('aria-disabled', 'true');
    expect(last).not.toBeDisabled();
    await userEvent.click(last);

    expect(onJump).not.toHaveBeenCalled();
  });
});

describe('StepTimeline with more than eight steps', () => {
  const MANY = Array.from({ length: MAX_DOTS + 3 }, (_, index) => `שלב ${index + 1} של המדריך`);

  it('is a bar that opens into the list, closed to begin with and told so to a screen reader', async () => {
    const onJump = vi.fn();
    render(<StepTimeline label="שלבים" steps={MANY} current={4} onJump={onJump} />);

    const bar = screen.getByRole('button', { name: /שלב 5 מתוך 11 · /, expanded: false });
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);

    await userEvent.click(bar);

    expect(bar).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(11);
    await userEvent.click(screen.getByRole('button', { name: /שלב 9 מתוך 11/ }));
    expect(onJump).toHaveBeenCalledWith(8);
    expect(bar).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('StepTimeline - the targets of a phone', () => {
  it('makes every dot a target of 44 x 44 px: its button is as wide as it is high, the 32 px dot drawn inside it', () => {
    renderTimeline();

    for (const dot of screen.getAllByRole('button')) {
      expect(dot.className).toContain('min-h-11');
      expect(dot.className).toContain('min-w-11');
    }
  });

  it('is the dots alone up to five steps, and for six to eight the dots with a bar for a phone, so no dot is under 44 px there', () => {
    const { rerender } = render(
      <StepTimeline label="שלבים" steps={['א', 'ב', 'ג', 'ד', 'ה']} current={0} onJump={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { expanded: false })).not.toBeInTheDocument();
    expect(PHONE_DOTS).toBe(5);

    rerender(
      <StepTimeline
        label="שלבים"
        steps={['א', 'ב', 'ג', 'ד', 'ה', 'ו']}
        current={0}
        onJump={vi.fn()}
      />,
    );
    // The phone's bar and the wider screen's dots are both there; which one is on show is a matter of the width.
    const bar = screen.getByRole('button', { expanded: false });
    expect(bar.parentElement?.className).toContain('min-[640px]:hidden');
    const lists = screen.getByRole('navigation').querySelectorAll('ol');
    expect(lists[1]?.parentElement?.className).toContain('max-[639px]:hidden');
  });
});

describe('StepTimeline - the reason a step is locked', () => {
  const reasonOf = (index: number) => (index >= 2 ? 'צריך לבחור קודם מצב' : undefined);

  it('says it in the name of a locked step that has a reason, and leaves the others as they were', () => {
    renderTimeline(1, { isLocked: (index: number) => index >= 2, lockReason: reasonOf });

    const nav = screen.getByRole('navigation', { name: 'שלבי התחלת המסחר' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'שלב 1 מתוך 4: בחירת בורסה',
      'שלב 2 מתוך 4: יצירת תת-חשבון',
      'שלב 3 מתוך 4: יצירת מפתח (צריך לבחור קודם מצב)',
      'שלב 4 מתוך 4: חיבור המפתח (צריך לבחור קודם מצב)',
    ]);
  });

  it('says nothing for a step that has a reason but is not locked', () => {
    renderTimeline(1, { isLocked: () => false, lockReason: reasonOf });

    const nav = screen.getByRole('navigation', { name: 'שלבי התחלת המסחר' });
    expect(within(nav).getByRole('button', { name: /שלב 3 מתוך 4/ })).toHaveAttribute(
      'aria-label',
      'שלב 3 מתוך 4: יצירת מפתח',
    );
  });

  it('keeps the plain name of a locked step that has no reason', () => {
    renderTimeline(1, { isLocked: (index: number) => index === 3 });

    const nav = screen.getByRole('navigation', { name: 'שלבי התחלת המסחר' });
    expect(within(nav).getByRole('button', { name: /שלב 4 מתוך 4/ })).toHaveAttribute(
      'aria-label',
      'שלב 4 מתוך 4: חיבור המפתח',
    );
  });
});
