import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectAvailable, expectUnavailable } from '../../test/availability.js';
import { ImageRemoveButton } from './ImageRemoveButton.js';

const NAME = 'מחיקת התמונה (פריט 2 בשלב 1)';

describe('ImageRemoveButton', () => {
  it('is a button named for the picture it deletes, with a trash that is not read and no word of its own', () => {
    render(<ImageRemoveButton label={NAME} busy={false} onRemove={() => undefined} />);

    const button = screen.getByRole('button', { name: NAME });
    expect(button).toHaveAttribute('type', 'button');
    // The name is the whole of what a reader gets, so there is no visible word that the name would have to contain (WCAG 2.5.3).
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('is large enough to press, round, and sits in a corner of the picture it is placed in', () => {
    render(<ImageRemoveButton label={NAME} busy={false} onRemove={() => undefined} />);

    expect(screen.getByRole('button', { name: NAME })).toHaveClass(
      'size-11',
      'rounded-full',
      'absolute',
      'top-2',
      'end-2',
    );
  });

  it('is red for deleting only, in the words of the design and not a raw colour', () => {
    render(<ImageRemoveButton label={NAME} busy={false} onRemove={() => undefined} />);

    const button = screen.getByRole('button', { name: NAME });
    expect(button).toHaveClass('text-danger-text', 'border-line-strong', 'bg-surface');
    expect(button.className).not.toMatch(/\b(?:bg|text|border)-(?:red|neutral|gray|slate)-/);
  });

  it('deletes when pressed, with the mouse or from the keyboard', async () => {
    const onRemove = vi.fn();
    render(<ImageRemoveButton label={NAME} busy={false} onRemove={onRemove} />);
    expectAvailable(screen.getByRole('button', { name: NAME }));

    await userEvent.click(screen.getByRole('button', { name: NAME }));
    screen.getByRole('button', { name: NAME }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');

    expect(onRemove).toHaveBeenCalledTimes(3);
  });

  it('waits while the editor is busy: it says so with aria-disabled, keeps the focus, and swallows the press', async () => {
    const onRemove = vi.fn();
    render(<ImageRemoveButton label={NAME} busy onRemove={onRemove} />);
    const button = screen.getByRole('button', { name: NAME });

    expectUnavailable(button);
    expect(button).not.toHaveAttribute('disabled');
    button.focus();
    expect(button).toHaveFocus();
    await userEvent.click(button);

    expect(onRemove).not.toHaveBeenCalled();
  });
});
