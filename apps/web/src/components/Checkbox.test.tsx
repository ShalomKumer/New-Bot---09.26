import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox.js';

describe('Checkbox', () => {
  it('is named by its sentence, including a link inside it', () => {
    render(
      <Checkbox
        label={
          <>
            אני מסכים ל<a href="/x">תנאים</a>
          </>
        }
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'אני מסכים לתנאים' })).not.toBeChecked();
  });

  it('is ticked from the keyboard with Space, and by a click on its sentence', async () => {
    const onChange = vi.fn();
    render(<Checkbox label="מסכים" onChange={onChange} />);

    await userEvent.tab();
    expect(screen.getByRole('checkbox')).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(onChange).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByText('מסכים'));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('says what is wrong under the sentence, marks the control invalid, and keeps other descriptions', () => {
    render(<Checkbox label="מסכים" error="יש לאשר" aria-describedby="extra" />);

    const box = screen.getByRole('checkbox');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription(/יש לאשר/);
    expect(box.getAttribute('aria-describedby')?.split(' ')).toContain('extra');
    expect(screen.getByText('יש לאשר')).toBeVisible();
  });

  it('is not marked invalid without an error', () => {
    render(<Checkbox label="מסכים" />);

    expect(screen.getByRole('checkbox')).not.toHaveAttribute('aria-invalid');
  });

  it('while locked: stays focusable and announced as unavailable, but a click or Space changes nothing', async () => {
    const onChange = vi.fn();
    render(<Checkbox label="מסכים" locked checked={false} onChange={onChange} />);

    await userEvent.tab();
    const box = screen.getByRole('checkbox');
    expect(box).toHaveFocus();
    expect(box).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard(' ');
    await userEvent.click(screen.getByText('מסכים'));

    expect(onChange).not.toHaveBeenCalled();
    expect(box).not.toBeChecked();
  });

  it('is drawn from the site tokens - a bordered box that fills with the accent when ticked', () => {
    render(<Checkbox label="מסכים" />);

    const box = screen.getByRole('checkbox');
    expect(box).toHaveClass('appearance-none', 'border-line-strong', 'checked:bg-accent');
    expect(box.className).not.toMatch(/\b(neutral|gray|blue|red)-\d/);
  });

  it('turns its border to the error colour with an error', () => {
    render(<Checkbox label="מסכים" error="יש לאשר" />);

    expect(screen.getByRole('checkbox')).toHaveClass('border-down');
  });

  it('cannot be ticked while disabled', async () => {
    const onChange = vi.fn();
    render(<Checkbox label="מסכים" disabled onChange={onChange} />);

    await userEvent.click(screen.getByText('מסכים'));

    expect(onChange).not.toHaveBeenCalled();
  });
});
