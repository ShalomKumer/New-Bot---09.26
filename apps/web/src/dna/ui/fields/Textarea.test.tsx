import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Textarea } from './Textarea.js';

describe('Textarea (the DNA)', () => {
  it('is named by its label and has five rows by default', () => {
    render(<Textarea label="הודעה" />);

    const field = screen.getByLabelText('הודעה');
    expect(field).toHaveAttribute('rows', '5');
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(field).not.toHaveAttribute('aria-describedby');
  });

  it('shows the error with a thick red edge, keeps the hint, and reads the error first', () => {
    render(
      <Textarea label="הודעה" error="ארוכה מדי: עד 2,000 תווים" hint="בלי סיסמאות או מפתחות" />,
    );

    const field = screen.getByLabelText('הודעה');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('ארוכה מדי: עד 2,000 תווים בלי סיסמאות או מפתחות');
    expect(field).toHaveClass('border-2', 'border-down');
  });

  // Rule 24 of docs/design.md: a text box never cuts what is pasted - the error says the limit.
  it('takes a long paste whole: it sets no maxlength, and the type refuses one', async () => {
    render(<Textarea label="הודעה" />);

    const field = screen.getByLabelText('הודעה');
    expect(field).not.toHaveAttribute('maxlength');
    await userEvent.click(field);
    await userEvent.paste('א'.repeat(5000));
    expect(field).toHaveValue('א'.repeat(5000));

    // @ts-expect-error - a text box never cuts what is pasted
    render(<Textarea label="אחרת" maxLength={5} />);
  });

  it('is held read-only while its form is sent, and keeps the focus', async () => {
    render(<Textarea label="הודעה" readOnly defaultValue="שלום" />);

    const field = screen.getByLabelText('הודעה');
    await userEvent.tab();
    expect(field).toHaveFocus();
    expect(field).not.toBeDisabled();
    expect(field).toHaveClass('read-only:bg-surface-2');
  });
});
