import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog.js';

// jsdom has no modal dialog: `test/dialogStandIn.ts` stands in for the `open` attribute, the `close` event, Escape and the focus going
// back. That the page behind is inert and that Tab stays inside is the browser's own and is walked in the gallery, not here.

/** A button that opens the question, as a page has, so that "focus goes back to it" can be checked. */
const Page = (props: Partial<ConfirmDialogProps> & { readonly startOpen?: boolean }) => {
  const { startOpen = false, onConfirm = () => undefined, ...rest } = props;
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        מחיקת הבוט
      </button>
      <ConfirmDialog
        title="למחוק את הבוט ETH סווינג?"
        confirmLabel="מחיקת הבוט לצמיתות"
        onConfirm={onConfirm}
        onCancel={() => setOpen(false)}
        {...rest}
        open={open}
      >
        הבוט והמפתח שלו יימחקו מהאתר.
      </ConfirmDialog>
    </>
  );
};

const dialog = () => screen.getByRole('alertdialog', { name: 'למחוק את הבוט ETH סווינג?' });

describe('ConfirmDialog (the DNA)', () => {
  it('is closed until it is asked, and then is a dialog named for the thing and described by the sentence', async () => {
    render(<Page />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הבוט' }));

    expect(dialog()).toHaveAccessibleDescription('הבוט והמפתח שלו יימחקו מהאתר.');
  });

  it('reads what the act does to money or positions with the sentence, when the dialog opens: it is part of its description', () => {
    render(<Page startOpen consequence="האתר אינו סוגר פוזיציות פתוחות בבורסה." />);

    expect(dialog()).toHaveAccessibleDescription(
      'הבוט והמפתח שלו יימחקו מהאתר. האתר אינו סוגר פוזיציות פתוחות בבורסה.',
    );
  });

  it('a careful act (turning off, replacing) is the thick outline and has no trash: red is for deleting only', () => {
    render(<Page startOpen tone="careful" confirmLabel="השבתת הבוט" />);

    const button = screen.getByRole('button', { name: 'השבתת הבוט' });
    expect(button.className).toContain('border-ink');
    expect(button.className).not.toContain('bg-danger');
    expect(button.querySelector('svg')).toBeNull();
  });

  it('starts with the focus on the way out, which is the first button and is read first', async () => {
    render(<Page />);

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הבוט' }));

    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();
    const names = [...dialog().querySelectorAll('button')].map((button) => button.textContent);
    expect(names).toEqual(['ביטול', 'מחיקת הבוט לצמיתות']);
  });

  it('names the confirming button for the act, in the red, with an icon that is not read', async () => {
    render(<Page startOpen />);

    const red = screen.getByRole('button', { name: 'מחיקת הבוט לצמיתות' });
    expect(red.className).toContain('bg-danger');
    expect(red.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('has one filled button, the red one: "ביטול" is an outline', async () => {
    render(<Page startOpen />);

    expect(screen.getByRole('button', { name: 'ביטול' }).className).not.toMatch(
      /\bbg-(cta|danger)\b/,
    );
    const filled = [...dialog().querySelectorAll('button')].filter((button) =>
      /\bbg-(cta|danger)\b/.test(button.className),
    );
    expect(filled).toHaveLength(1);
  });

  it('asks the page to close on "ביטול" and on Escape, and gives the focus back to the button that opened it', async () => {
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'מחיקת הבוט' });

    await userEvent.click(opener);
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();

    await userEvent.click(opener);
    expect(dialog()).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('follows a close that the browser made without asking (a second Escape): the question can be opened again', async () => {
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'מחיקת הבוט' });
    await userEvent.click(opener);

    act(() => (dialog() as HTMLDialogElement).close());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await userEvent.click(opener);
    expect(dialog()).toBeInTheDocument();
  });

  it('does not close by itself when it is confirmed: the page decides, so a failed act keeps the question open', async () => {
    const onConfirm = vi.fn();
    render(<Page startOpen onConfirm={onConfirm} />);

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הבוט לצמיתות' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeInTheDocument();
  });

  it('shows the consequence in the serious zone, inside the dialog', () => {
    render(<Page startOpen consequence="פוזיציות פתוחות בבורסה נשארות פתוחות." />);

    const note = screen.getByRole('note');
    expect(dialog()).toContainElement(note);
    expect(note).toHaveTextContent('פוזיציות פתוחות בבורסה נשארות פתוחות.');
  });

  it('while it is being sent: the red button turns, is aria-disabled and not disabled, and Escape and "ביטול" do nothing', async () => {
    const onConfirm = vi.fn();
    render(<Page startOpen confirming onConfirm={onConfirm} />);
    const red = screen.getByRole('button', { name: 'מחיקת הבוט לצמיתות' });

    expect(red).toHaveAttribute('aria-disabled', 'true');
    expect(red).toHaveAttribute('aria-busy', 'true');
    expect(red).not.toBeDisabled();
    await userEvent.click(red);
    expect(onConfirm).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(dialog()).toBeInTheDocument();
  });

  it('can be told another word for the way out', async () => {
    render(<Page startOpen cancelLabel="אל תמחקו" />);

    expect(screen.getByRole('button', { name: 'אל תמחקו' })).toHaveFocus();
  });
});

describe('ConfirmDialog (the DNA) - a question that holds a form', () => {
  const FormPage = ({ onSubmit }: { readonly onSubmit: () => void }) => {
    const [open, setOpen] = useState(true);
    return (
      <ConfirmDialog
        open={open}
        title="להעביר את הבוט למסחר אוטומטי?"
        confirmLabel="מעבר למסחר אוטומטי"
        tone="careful"
        formId="the-form"
        onConfirm={() => {
          throw new Error('with a form, the form decides: onConfirm is never called');
        }}
        onCancel={() => setOpen(false)}
      >
        <form
          id="the-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <label>
            סיסמה
            <input type="password" />
          </label>
        </form>
      </ConfirmDialog>
    );
  };

  it('is submitted by the confirming button, which is the one that submits', async () => {
    const onSubmit = vi.fn();
    render(<FormPage onSubmit={onSubmit} />);

    const confirm = screen.getByRole('button', { name: 'מעבר למסחר אוטומטי' });
    expect(confirm).toHaveAttribute('type', 'submit');
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveAttribute('type', 'button');
    await userEvent.click(confirm);

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('is submitted by Enter in a field - once, and never as a cancel', async () => {
    const onSubmit = vi.fn();
    render(<FormPage onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText('סיסמה'), 'secret{Enter}');

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('stays a plain button without a form: it calls onConfirm', async () => {
    const onConfirm = vi.fn();
    render(<Page startOpen onConfirm={onConfirm} />);

    const confirm = screen.getByRole('button', { name: 'מחיקת הבוט לצמיתות' });
    expect(confirm).toHaveAttribute('type', 'button');
    await userEvent.click(confirm);

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
