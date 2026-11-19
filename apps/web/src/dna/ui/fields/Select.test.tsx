import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select.js';

const options = (
  <>
    <option value="">הכול</option>
    <option value="a">א</option>
  </>
);

describe('Select (the DNA)', () => {
  it('is named by its label and holds its options', () => {
    render(
      <Select label="מצב" defaultValue="">
        {options}
      </Select>,
    );

    expect(screen.getByRole('combobox', { name: 'מצב' })).toBeVisible();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'הכול',
      'א',
    ]);
  });

  it('reports a choice', async () => {
    const onChange = vi.fn();
    render(
      <Select label="מצב" value="" onChange={(event) => onChange(event.target.value)}>
        {options}
      </Select>,
    );

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'מצב' }), 'a');

    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('shows what is wrong under the field, and marks the field as invalid', () => {
    render(
      <Select label="נושא" defaultValue="" error="נא לבחור נושא" hint="אחד מהרשימה">
        {options}
      </Select>,
    );

    const select = screen.getByRole('combobox', { name: 'נושא' });
    expect(select).toBeInvalid();
    expect(select).toHaveAccessibleDescription('נא לבחור נושא אחד מהרשימה');
    expect(select).toHaveClass('border-2', 'border-down');
  });

  it('does not take the look of a held text field: `:read-only` matches every select, so it would be grey always (found in the browser walk of the contact page)', () => {
    const { rerender } = render(
      <Select label="מצב" defaultValue="">
        {options}
      </Select>,
    );
    const free = screen.getByRole('combobox', { name: 'מצב' });
    expect(free.className).not.toContain('read-only:');
    expect(free.className).toContain('bg-surface');
    expect(free.className).not.toContain('bg-surface-2');

    // A select that is held says so in its own classes and with aria-disabled, not with the pseudo-class.
    rerender(
      <Select label="מצב" defaultValue="" locked>
        {options}
      </Select>,
    );
    const held = screen.getByRole('combobox', { name: 'מצב' });
    expect(held.className).not.toContain('read-only:');
    expect(held.className).toContain('bg-surface-2');
    expect(held).toHaveAttribute('aria-disabled', 'true');
  });

  it('is valid, and says nothing, without an error', () => {
    render(
      <Select label="נושא" defaultValue="" error="">
        {options}
      </Select>,
    );

    const select = screen.getByRole('combobox', { name: 'נושא' });
    expect(select).not.toHaveAttribute('aria-invalid');
    expect(select).not.toHaveAttribute('aria-describedby');
    expect(select).toHaveClass('h-(--h-control)', 'rounded-field', 'border-line-strong');
  });

  describe('locked (the form is being sent: rule 16 of docs/design.md)', () => {
    it('is announced as unavailable but stays focusable, never `disabled`', async () => {
      render(
        <Select label="מצב" value="" locked onChange={vi.fn()}>
          {options}
        </Select>,
      );

      const select = screen.getByRole('combobox', { name: 'מצב' });
      expect(select).toHaveAttribute('aria-disabled', 'true');
      expect(select).not.toBeDisabled();
      await userEvent.tab();
      expect(select).toHaveFocus();
    });

    it('is not opened by the pointer, and no key but Tab acts on it', () => {
      render(
        <Select label="מצב" value="" locked onChange={vi.fn()}>
          {options}
        </Select>,
      );
      const select = screen.getByRole('combobox', { name: 'מצב' });

      // `fireEvent` returns false when the default was prevented.
      expect(fireEvent.mouseDown(select)).toBe(false);
      for (const key of ['ArrowDown', 'ArrowUp', ' ', 'Enter', 'a']) {
        expect(fireEvent.keyDown(select, { key })).toBe(false);
      }
      expect(fireEvent.keyDown(select, { key: 'Tab' })).toBe(true);
    });

    it('does not pass a change on, so a controlled select stays as it was', async () => {
      const onChange = vi.fn();
      render(
        <Select label="מצב" value="" locked onChange={onChange}>
          {options}
        </Select>,
      );

      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'מצב' }), 'a');

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('combobox', { name: 'מצב' })).toHaveValue('');
    });

    it('lets the pointer and the keys through when it is not locked, and calls the caller’s own listeners', () => {
      const onMouseDown = vi.fn();
      const onKeyDown = vi.fn();
      render(
        <Select label="מצב" defaultValue="" onMouseDown={onMouseDown} onKeyDown={onKeyDown}>
          {options}
        </Select>,
      );
      const select = screen.getByRole('combobox', { name: 'מצב' });

      expect(fireEvent.mouseDown(select)).toBe(true);
      expect(fireEvent.keyDown(select, { key: 'ArrowDown' })).toBe(true);
      expect(onMouseDown).toHaveBeenCalledOnce();
      expect(onKeyDown).toHaveBeenCalledOnce();
    });
  });
});
