import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AmountsContext } from '../../../contexts/amounts/AmountsContext.js';
import { HideAmountsButton } from './HideAmountsButton.js';

const renderButton = (hidden: boolean, toggle: () => void = () => undefined) =>
  render(
    <AmountsContext.Provider value={{ hidden, notSaved: false, toggle }}>
      <HideAmountsButton />
    </AmountsContext.Provider>,
  );

describe('HideAmountsButton (the eye of the bar)', () => {
  it('has one label that never changes, and says its state in aria-pressed', () => {
    const shown = renderButton(false);
    expect(screen.getByRole('button', { name: 'הסתרת הסכומים' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    shown.unmount();

    renderButton(true);
    expect(screen.getByRole('button', { name: 'הסתרת הסכומים' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('is a real button of 44 px or more, reached and pressed from the keyboard', async () => {
    const toggle = vi.fn();
    renderButton(false, toggle);
    const button = screen.getByRole('button', { name: 'הסתרת הסכומים' });

    expect(button).toHaveClass('size-11');
    await userEvent.tab();
    expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(toggle).toHaveBeenCalledTimes(2);
  });

  it('draws the eye open while the amounts are shown and shut while they are hidden, and the icon says nothing by itself', () => {
    const shown = renderButton(false);
    const open = shown.container.querySelector('svg')?.innerHTML;
    expect(shown.container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    shown.unmount();

    const shut = renderButton(true);
    expect(shut.container.querySelector('svg')?.innerHTML).not.toBe(open);
  });
});
