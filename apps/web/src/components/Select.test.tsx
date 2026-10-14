import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select.js';

describe('Select', () => {
  it('is named by its label and holds its options', () => {
    render(
      <Select label="מצב" defaultValue="">
        <option value="">הכול</option>
        <option value="a">א</option>
      </Select>,
    );
    const select = screen.getByRole('combobox', { name: 'מצב' });
    expect(select).toBeVisible();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'הכול',
      'א',
    ]);
  });

  it('reports a choice', async () => {
    const onChange = vi.fn();
    render(
      <Select label="מצב" value="" onChange={(event) => onChange(event.target.value)}>
        <option value="">הכול</option>
        <option value="a">א</option>
      </Select>,
    );
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'מצב' }), 'a');
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('keeps two selects apart', () => {
    render(
      <>
        <Select label="אחד" defaultValue="">
          <option value="">-</option>
        </Select>
        <Select label="שניים" defaultValue="">
          <option value="">-</option>
        </Select>
      </>,
    );
    expect(screen.getByRole('combobox', { name: 'אחד' })).not.toBe(
      screen.getByRole('combobox', { name: 'שניים' }),
    );
  });
});
