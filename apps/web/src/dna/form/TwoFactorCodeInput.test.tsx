import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { isSecretField } from '../character/gaze.js';
import { TwoFactorCodeInput } from './TwoFactorCodeInput.js';

const Harness = ({ withSwitch = true, error }: { withSwitch?: boolean; error?: string }) => {
  const [value, setValue] = useState('');
  const [backup, setBackup] = useState(false);
  return (
    <TwoFactorCodeInput
      value={value}
      onChange={(event) => setValue(event.target.value)}
      backup={backup}
      {...(withSwitch
        ? {
            onBackupChange: (next: boolean) => {
              setBackup(next);
              setValue('');
            },
          }
        : {})}
      error={error}
      hint="שישה ספרות מהאפליקציה"
    />
  );
};

describe('TwoFactorCodeInput (the DNA)', () => {
  it('is one wide field for the six digits: the number pad, the browser’s one-time-code autofill, left to right', () => {
    render(<Harness />);

    const field = screen.getByLabelText('קוד אימות');
    expect(field).toHaveAttribute('inputmode', 'numeric');
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    expect(field).toHaveAttribute('dir', 'ltr');
    expect(field).toHaveAttribute('type', 'text');
    expect(field).toHaveAccessibleDescription('שישה ספרות מהאפליקציה');
  });

  it('draws the digits large and spaced, tabular, so they read as a code', () => {
    render(<Harness />);

    expect(screen.getByLabelText('קוד אימות')).toHaveClass(
      'text-lead',
      'tabular-nums',
      'tracking-[0.3em]',
    );
  });

  it('never cuts what is pasted: no maxlength, and a code with a space in it is kept', async () => {
    render(<Harness />);
    const field = screen.getByLabelText('קוד אימות');

    expect(field).not.toHaveAttribute('maxlength');
    await userEvent.click(field);
    await userEvent.paste('123 456');
    expect(field).toHaveValue('123 456');
  });

  it('is a secret to Or, in both its forms: its name says so, and Or shuts its eyes', async () => {
    render(<Harness />);

    expect(isSecretField(screen.getByLabelText('קוד אימות'))).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));
    expect(isSecretField(screen.getByLabelText('קוד גיבוי'))).toBe(true);
  });

  describe('the backup code', () => {
    it('is a text button under the field, which changes the label, the hint and the keyboard, and keeps the focus in the field', async () => {
      render(<Harness />);

      await userEvent.click(screen.getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));

      const field = screen.getByLabelText('קוד גיבוי');
      expect(field).toHaveAttribute('inputmode', 'text');
      expect(field).toHaveAttribute('autocomplete', 'off');
      expect(field).toHaveAccessibleDescription(/abcde-fghjk/);
      expect(field).toHaveClass('text-lead');
      expect(field).not.toHaveClass('tracking-[0.3em]');
      expect(field).toHaveFocus();
    });

    it('has a way back to the code from the app', async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));

      await userEvent.click(screen.getByRole('button', { name: 'חזרה לקוד מהאפליקציה' }));

      expect(screen.getByLabelText('קוד אימות')).toHaveFocus();
    });

    it('is offered only where a backup code means something: with no switch, there is no button', () => {
      render(<Harness withSwitch={false} />);

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  it('shows an error under the field, and marks the field invalid', () => {
    render(<Harness error="הקוד לא נכון" />);

    const field = screen.getByLabelText('קוד אימות');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/הקוד לא נכון/);
  });
});
