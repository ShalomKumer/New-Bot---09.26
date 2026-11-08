import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Input } from './Input.js';

describe('Input', () => {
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

  it('shows the error and links it to the field', () => {
    render(<Input label="אימייל" type="email" error="כתובת לא תקינה" />);

    const field = screen.getByLabelText('אימייל');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('כתובת לא תקינה');
  });

  it('shows the hint until an error replaces it', () => {
    const { rerender } = render(<Input label="סיסמה" type="password" hint="לפחות 10 תווים" />);

    expect(screen.getByLabelText('סיסמה')).toHaveAccessibleDescription('לפחות 10 תווים');

    rerender(<Input label="סיסמה" type="password" hint="לפחות 10 תווים" error="קצרה מדי" />);

    expect(screen.getByLabelText('סיסמה')).toHaveAccessibleDescription('קצרה מדי');
    expect(screen.queryByText('לפחות 10 תווים')).not.toBeInTheDocument();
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

  it('has no reveal button for non-password fields', () => {
    render(<Input label="אימייל" type="email" />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
