import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RadioCards } from './RadioCards.js';

const OPTIONS = [
  { value: 'auto', title: 'אוטומטי', children: <span>עושה הכול לבד</span> },
  { value: 'manual', title: 'ידני', children: <span>שואל לפני כל פקודה</span> },
] as const;

const renderCards = (extra: Partial<Parameters<typeof RadioCards>[0]> = {}) => {
  const onChange = vi.fn();
  render(
    <RadioCards
      legend="איך לפעול?"
      name="how"
      options={OPTIONS}
      value={null}
      onChange={onChange}
      {...extra}
    />,
  );
  return onChange;
};

describe('RadioCards (the DNA)', () => {
  it('is one group with a legend and real radios, and nothing chosen when it has no value', () => {
    renderCards();

    const group = screen.getByRole('group', { name: 'איך לפעול?' });
    const radios = screen.getAllByRole('radio');
    expect(group).toContainElement(radios[0]!);
    expect(radios).toHaveLength(2);
    expect(radios.every((radio) => radio.getAttribute('name') === 'how')).toBe(true);
    expect(radios.some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
  });

  it('names each choice by its title and describes it with the rest of its card, so a name read at every move stays short', () => {
    renderCards();

    expect(screen.getByRole('radio', { name: 'אוטומטי' })).toHaveAccessibleDescription(
      'עושה הכול לבד',
    );
    expect(screen.getByRole('radio', { name: 'ידני' })).toHaveAccessibleDescription(
      'שואל לפני כל פקודה',
    );
  });

  it('is chosen by a press anywhere on its card, and says which it was', async () => {
    const onChange = renderCards();

    await userEvent.click(screen.getByText('שואל לפני כל פקודה'));

    expect(onChange).toHaveBeenCalledWith('manual');
  });

  it('is chosen from the keyboard: Tab into the group, the arrow moves and chooses', async () => {
    const onChange = renderCards({ value: 'auto' });

    await userEvent.tab();
    expect(screen.getByRole('radio', { name: /^אוטומטי/ })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');

    expect(onChange).toHaveBeenCalledWith('manual');
  });

  it('shows the chosen value, and only that one', () => {
    renderCards({ value: 'manual' });

    expect(screen.getByRole('radio', { name: /^ידני/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^אוטומטי/ })).not.toBeChecked();
  });

  it('says what is wrong under the group, ties it to every choice and marks them invalid', () => {
    renderCards({ error: 'צריך לבחור' });

    const radios = screen.getAllByRole('radio');
    for (const radio of radios) {
      expect(radio).toHaveAttribute('aria-invalid', 'true');
      // The error is read first, and the card's own words stay beside it.
      expect(radio).toHaveAccessibleDescription(/^צריך לבחור .+/);
    }
  });

  it('has no error mark, and no error in its description, when nothing is wrong', () => {
    renderCards({ error: '' });

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toHaveAttribute('aria-invalid');
      expect(radio.getAttribute('aria-describedby')).not.toMatch(/error/);
    }
  });

  it('gives the first choice to whoever asks, so a refusal can put the focus there', () => {
    const firstRef = createRef<HTMLInputElement>();
    renderCards({ firstRef });

    expect(firstRef.current).toBe(screen.getAllByRole('radio')[0]);
  });

  it('is held while locked: said unavailable, still focusable, and a press changes nothing', async () => {
    const onChange = renderCards({ locked: true });

    const radio = screen.getByRole('radio', { name: /^ידני/ });
    expect(radio).toHaveAttribute('aria-disabled', 'true');
    expect(radio).not.toBeDisabled();
    await userEvent.click(radio);

    expect(onChange).not.toHaveBeenCalled();
  });
});
