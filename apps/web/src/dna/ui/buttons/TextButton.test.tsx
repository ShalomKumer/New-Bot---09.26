import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { inlineLinkClassName, textActionClassName } from './buttonStyles.js';
import { TextButton } from './TextButton.js';

describe('TextButton (the DNA)', () => {
  it('is a plain button by default and calls onClick', async () => {
    const onClick = vi.fn();
    render(<TextButton onClick={onClick}>שינוי שם</TextButton>);

    const button = screen.getByRole('button', { name: 'שינוי שם' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('is 44 px high at least, so it can be pressed, and does not overlap its neighbours', () => {
    render(<TextButton>שינוי שם</TextButton>);

    expect(screen.getByRole('button')).toHaveClass('min-h-11');
  });

  it('is a link colour by default and the small red words for a deletion', () => {
    const { rerender } = render(<TextButton>שינוי שם</TextButton>);
    expect(screen.getByRole('button')).toHaveClass('text-link');

    rerender(<TextButton tone="danger">מחיקה</TextButton>);
    expect(screen.getByRole('button')).toHaveClass('text-danger-text');
  });

  it('unavailable: muted, still in the tab order, and the click is swallowed', async () => {
    const onClick = vi.fn();
    render(
      <TextButton aria-disabled="true" onClick={onClick}>
        שינוי שם
      </TextButton>,
    );

    const button = screen.getByRole('button');
    expect(button).not.toHaveAttribute('disabled');
    expect(button).toHaveClass('aria-disabled:text-muted');
    await userEvent.tab();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('the class names of text actions', () => {
  it('textActionClassName takes a class of its own', () => {
    expect(textActionClassName('link', '-ms-2.5').split(' ')).toContain('-ms-2.5');
  });

  // Rule 8 of docs/design.md: a link inside a sentence has a 44 px target made of an invisible area around it.
  it('a link inside a sentence has an invisible area about 14 px above and below, and no line moves', () => {
    const classes = inlineLinkClassName.split(' ');

    expect(classes).toContain('relative');
    expect(classes).toContain('after:absolute');
    expect(classes).toContain('after:-inset-y-3.5');
    expect(classes).toContain('after:inset-x-0');
    // Padding or a margin would move the lines; the area is a pseudo-element.
    expect(classes.filter((c) => /^(p|m)[xytblrse]?-/.test(c))).toEqual([]);
  });

  it('uses no colour of the old look', () => {
    expect(
      `${textActionClassName('link')} ${textActionClassName('danger')} ${inlineLinkClassName}`,
    ).not.toMatch(/accent|ink-muted|surface-secondary/);
  });
});
