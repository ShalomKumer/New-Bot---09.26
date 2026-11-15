import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox.js';

describe('Checkbox (the DNA)', () => {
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

  it('says what is wrong under the sentence with an icon, marks the control invalid, and keeps other descriptions', () => {
    const { container } = render(
      <Checkbox label="מסכים" error="יש לאשר" aria-describedby="extra" />,
    );

    const box = screen.getByRole('checkbox');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription(/יש לאשר/);
    expect(box.getAttribute('aria-describedby')?.split(' ')).toContain('extra');
    expect(screen.getByText('יש לאשר')).toBeVisible();
    expect(container.querySelector('p svg')).toHaveAttribute('aria-hidden', 'true');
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
    expect(box).not.toBeDisabled();
    await userEvent.keyboard(' ');
    await userEvent.click(screen.getByText('מסכים'));

    expect(onChange).not.toHaveBeenCalled();
    expect(box).not.toBeChecked();
  });

  it('cannot be ticked while disabled', async () => {
    const onChange = vi.fn();
    render(<Checkbox label="מסכים" disabled onChange={onChange} />);

    await userEvent.click(screen.getByText('מסכים'));

    expect(onChange).not.toHaveBeenCalled();
  });

  describe('the look (jsdom does no CSS, so the classes are what there is to pin)', () => {
    it('is a 24 px bordered box with a 5 px corner that fills with the brand green when ticked', () => {
      render(<Checkbox label="מסכים" />);

      const box = screen.getByRole('checkbox');
      expect(box).toHaveClass(
        'appearance-none',
        'size-6',
        'rounded-check',
        'border-[1.5px]',
        'border-line-strong',
        'checked:bg-brand',
        'checked:border-brand',
      );
      expect(box.className).not.toMatch(/\b(neutral|gray|blue|red)-\d/);
    });

    it('turns its edge thick and red with an error', () => {
      render(<Checkbox label="מסכים" error="יש לאשר" />);

      const box = screen.getByRole('checkbox');
      expect(box).toHaveClass('border-2', 'border-down');
      expect(box).not.toHaveClass('border-[1.5px]');
    });

    // In Windows' forced-colours mode a tick hidden by its colour would show; `visibility` hides it for real.
    it('hides the tick with visibility, never with a colour or an opacity', () => {
      const { container } = render(<Checkbox label="מסכים" />);

      const tick = container.querySelector('svg');
      expect(tick).toHaveClass('invisible', 'peer-checked:visible', 'text-on-brand');
      expect(tick?.getAttribute('class')).not.toMatch(/text-transparent|opacity-0|hidden(?!\w)/);
    });

    it('is a row 44 px high: the box and the sentence each carry 10 px above and below', () => {
      const { container } = render(<Checkbox label="מסכים" />);

      expect(container.querySelector('span.relative')).toHaveClass('my-2.5', 'size-6');
      // The 12 px between the box and the sentence is the sentence's own padding, so a press there still ticks the box.
      expect(screen.getByText('מסכים')).toHaveClass('py-2.5', 'ps-3', 'leading-6');
    });

    it('mutes the sentence while locked', () => {
      render(<Checkbox label="מסכים" locked />);

      expect(screen.getByText('מסכים')).toHaveClass('cursor-not-allowed', 'text-muted');
    });
  });
});
