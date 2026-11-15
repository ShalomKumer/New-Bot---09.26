import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Input } from './Input.js';

describe('Input (the DNA)', () => {
  it('associates the label with the field', () => {
    render(<Input label="שם" name="name" />);

    expect(screen.getByLabelText('שם')).toHaveAttribute('name', 'name');
  });

  it('is valid and undescribed when there is nothing to say', () => {
    render(<Input label="שם" />);

    const field = screen.getByLabelText('שם');
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(field).not.toHaveAttribute('aria-describedby');
  });

  it('shows the error with an icon, links it to the field, and marks the field invalid', () => {
    const { container } = render(<Input label="אימייל" type="email" error="כתובת לא תקינה" />);

    const field = screen.getByLabelText('אימייל');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('כתובת לא תקינה');
    // The icon is decoration: the words carry the error, so colour and icon are never the only signal.
    expect(container.querySelector('p svg')).toHaveAttribute('aria-hidden', 'true');
    // It comes in without the spring's overshoot.
    expect(screen.getByText('כתובת לא תקינה').closest('p')).toHaveClass('error-in');
  });

  it('keeps the hint beside an error, and reads the error first (the sign-in pages show both)', () => {
    const { rerender } = render(<Input label="סיסמה" type="password" hint="לפחות 10 תווים" />);

    expect(screen.getByLabelText('סיסמה')).toHaveAccessibleDescription('לפחות 10 תווים');

    rerender(<Input label="סיסמה" type="password" hint="לפחות 10 תווים" error="קצרה מדי" />);

    expect(screen.getByLabelText('סיסמה')).toHaveAccessibleDescription('קצרה מדי לפחות 10 תווים');
    expect(screen.getByText('לפחות 10 תווים')).toBeVisible();
  });

  it('keeps a description the caller points at, after its own', () => {
    render(
      <>
        <p id="extra">עוד הסבר</p>
        <Input label="שם" error="חסר" aria-describedby="extra" />
      </>,
    );

    expect(screen.getByLabelText('שם')).toHaveAccessibleDescription('חסר עוד הסבר');
  });

  it('treats an empty error as no error', () => {
    render(<Input label="שם" error="" />);

    expect(screen.getByLabelText('שם')).not.toHaveAttribute('aria-invalid');
  });

  it('writes email and password fields left-to-right, text fields inherit', () => {
    render(
      <>
        <Input label="אימייל" type="email" />
        <Input label="סיסמה" type="password" />
        <Input label="שם" />
      </>,
    );

    expect(screen.getByLabelText('אימייל')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('סיסמה')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('שם')).not.toHaveAttribute('dir');
  });

  it('lets the caller override the direction', () => {
    render(<Input label="אימייל" type="email" dir="rtl" />);

    expect(screen.getByLabelText('אימייל')).toHaveAttribute('dir', 'rtl');
  });

  it('reveals and hides a password without losing its value', async () => {
    render(<Input label="סיסמה" type="password" defaultValue="s3cret-value" />);

    const field = screen.getByLabelText('סיסמה');
    expect(field).toHaveAttribute('type', 'password');

    await userEvent.click(screen.getByRole('button', { name: 'הצג סיסמה' }));
    expect(field).toHaveAttribute('type', 'text');
    expect(field).toHaveValue('s3cret-value');

    await userEvent.click(screen.getByRole('button', { name: 'הסתר סיסמה' }));
    expect(field).toHaveAttribute('type', 'password');
  });

  // The name already says what the next press does ("show" / "hide"); `aria-pressed` on top of it would say the opposite.
  it('names the act of the reveal button and does not also announce a pressed state', async () => {
    render(<Input label="סיסמה" type="password" />);

    const show = screen.getByRole('button', { name: 'הצג סיסמה' });
    expect(show).not.toHaveAttribute('aria-pressed');
    await userEvent.click(show);
    expect(screen.getByRole('button', { name: 'הסתר סיסמה' })).not.toHaveAttribute('aria-pressed');
  });

  it('has no reveal button for non-password fields', () => {
    render(<Input label="אימייל" type="email" />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('gives the reveal button a 44 px target at the field’s own end, and room so the text does not run under it', () => {
    render(<Input label="סיסמה" type="password" />);

    expect(screen.getByRole('button', { name: 'הצג סיסמה' })).toHaveClass('size-11', 'end-0.75');
    expect(screen.getByLabelText('סיסמה')).toHaveClass('pe-14');
  });

  it('is held read-only while its form is sent, and keeps the focus', async () => {
    render(<Input label="שם" readOnly defaultValue="דנה" />);

    const field = screen.getByLabelText('שם');
    expect(field).not.toBeDisabled();
    await userEvent.tab();
    expect(field).toHaveFocus();
    await userEvent.keyboard('x');
    expect(field).toHaveValue('דנה');
    expect(field).toHaveClass('read-only:bg-surface-2', 'read-only:cursor-not-allowed');
  });

  describe('the look (jsdom does no CSS, so the classes are what there is to pin)', () => {
    it('is 50 px high, with an 8 px corner, a 16 px text and a 1.5 px edge in line-strong', () => {
      render(<Input label="שם" />);

      expect(screen.getByLabelText('שם')).toHaveClass(
        'h-(--h-control)',
        'rounded-field',
        'text-field',
        'border-[1.5px]',
        'border-line-strong',
        'bg-surface',
      );
    });

    it('with an error the edge is thick and red, and the hover does not change it', () => {
      render(<Input label="שם" error="חסר" />);

      const field = screen.getByLabelText('שם');
      expect(field).toHaveClass('border-2', 'border-down');
      expect(field).not.toHaveClass('border-[1.5px]');
      expect(field.className).not.toMatch(/hover:border/);
    });

    it('uses no colour of the old look', () => {
      render(<Input label="סיסמה" type="password" error="x" hint="y" />);

      expect(document.body.innerHTML).not.toMatch(/accent|ink-muted|surface-secondary/);
    });
  });

  // Rule 24 of docs/design.md: a text box never cuts what is pasted. The type refuses `maxLength`; the error says the limit.
  it('sets no maxlength, takes a long paste whole, and the type refuses a maxLength', async () => {
    render(<Input label="שם" />);

    const field = screen.getByLabelText('שם');
    expect(field).not.toHaveAttribute('maxlength');
    await userEvent.click(field);
    await userEvent.paste('א'.repeat(500));
    expect(field).toHaveValue('א'.repeat(500));

    // (At run time a JavaScript caller could still pass one; the type is the guard for the code, this test for the component.)
    // @ts-expect-error - a text box never cuts what is pasted
    render(<Input label="אחר" maxLength={5} />);
  });

  it('takes more classes for the box itself, and keeps its own', () => {
    render(<Input label="קוד" inputClassName="text-lead tracking-[0.3em]" />);

    const field = screen.getByLabelText('קוד');
    expect(field).toHaveClass('text-lead', 'tracking-[0.3em]');
    expect(field).toHaveClass('h-(--h-control)', 'border-line-strong');
  });
});
