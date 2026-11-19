import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import type { AccountSummary, User } from '../../api/authClient.js';
import { expectAvailable, expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AccountPage } from './AccountPage.js';

const EMAIL = 'dana@example.com';
const NEW_EMAIL = 'dana.new@example.com';
const PASSWORD = 'correct horse battery staple';

const announcement = () => document.querySelector('.sr-only[aria-live]');
const inPage = () => within(screen.getByRole('main'));

interface Options {
  readonly user?: User;
  readonly password?: boolean;
  readonly pendingEmail?: string | null;
  readonly configure?: (client: ReturnType<typeof createFakeAuthClient>) => void;
}

const ready = async ({
  user = sampleUser({ emailVerified: true }),
  password = true,
  pendingEmail = null,
  configure = () => {},
}: Options = {}) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(user);
  const summary: AccountSummary = {
    user,
    signIn: { password, google: !password },
    backupCodesLeft: user.twoFactorEnabled ? 7 : null,
    pendingEmail,
  };
  client.account.mockResolvedValue(summary);
  client.requestEmailChange.mockResolvedValue(NEW_EMAIL);
  configure(client);
  renderApp(
    <Routes>
      <Route path="/account" element={<AccountPage />} />
    </Routes>,
    { route: '/account', client },
  );
  await screen.findByRole('heading', { level: 2, name: 'פרטים' });
  return client;
};

const trigger = () => screen.getByRole('button', { name: 'החלפת כתובת' });
// The page has a "current password" field in the password card too: look inside this form only.
const form = () => within(screen.getByRole('form', { name: 'החלפת כתובת אימייל' }));
const field = (label: string) => form().getByLabelText(label);
const send = () => screen.getByRole('button', { name: 'שליחת קישור אישור' });

const paste = async (label: string, text: string) => {
  if (text === '') return;
  await userEvent.click(field(label));
  await userEvent.paste(text);
};
const fill = async (address = NEW_EMAIL, password = PASSWORD) => {
  await paste('כתובת חדשה', address);
  await paste('סיסמה נוכחית', password);
};

const withTwoFactor = (client: ReturnType<typeof createFakeAuthClient>) =>
  client.requestEmailChange.mockResolvedValue(NEW_EMAIL);
const twoFactorUser = () => sampleUser({ emailVerified: true, twoFactorEnabled: true });

describe('changing the address', () => {
  it('shows the address with a button to change it, and no form yet', async () => {
    await ready();

    expect(inPage().getByText(EMAIL)).toBeInTheDocument();
    expect(trigger()).toHaveAccessibleDescription(EMAIL);
    expect(screen.queryByLabelText('כתובת חדשה')).not.toBeInTheDocument();
  });

  it('opens a form with the focus on the new address, asking for the password and nothing else', async () => {
    await ready();

    await userEvent.click(trigger());

    const address = field('כתובת חדשה');
    expect(address).toHaveFocus();
    expect(address).toHaveAttribute('type', 'email');
    // Not "email": the browser would offer the address the account has now.
    expect(address).toHaveAttribute('autocomplete', 'off');
    expect(address).toHaveAttribute('dir', 'ltr');
    expect(field('סיסמה נוכחית')).toHaveAttribute('autocomplete', 'current-password');
    // The account's own address, for the password manager only: so it does not take the new one for
    // the username of the saved password.
    const username = screen
      .getByRole('form', { name: 'החלפת כתובת אימייל' })
      .querySelector<HTMLInputElement>('input[autocomplete="username"]');
    expect(username).toHaveValue(EMAIL);
    expect(username).toHaveAttribute('aria-hidden', 'true');
    expect(username).toHaveAttribute('tabindex', '-1');
    expect(form().queryByLabelText('קוד אימות')).not.toBeInTheDocument();
    expect(inPage().getByText(/הכתובת תתחלף רק אחרי שתפתחו אותו/)).toBeInTheDocument();
    // The old address is sent a way back, valid for a week: the form says so, and says what that costs.
    expect(inPage().getByText(/קישור בתוקף ל־7 ימים שמחזיר אותה לחשבון/)).toBeInTheDocument();
    expect(inPage().getByText(/אם אין לכם שליטה בתיבה הנוכחית/)).toBeInTheDocument();
    expect(inPage().getByText(/להפעיל קודם אימות דו-שלבי/)).toBeInTheDocument();
  });

  it('closes with Escape or Cancel, and the focus goes back to the button', async () => {
    await ready();

    await userEvent.click(trigger());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByLabelText('כתובת חדשה')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.queryByLabelText('כתובת חדשה')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('opens empty each time', async () => {
    await ready();
    await userEvent.click(trigger());
    await fill();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(trigger());

    expect(field('כתובת חדשה')).toHaveValue('');
    expect(field('סיסמה נוכחית')).toHaveValue('');
  });

  it('sends the link and says where it went - the address of the account does not move', async () => {
    const client = await ready();
    await userEvent.click(trigger());
    await fill(`  ${NEW_EMAIL}  `);

    await userEvent.click(send());

    expect(client.requestEmailChange).toHaveBeenCalledExactlyOnceWith(NEW_EMAIL, PASSWORD);
    const note = await inPage().findByText(/שלחנו קישור אישור אל/);
    expect(note).toHaveTextContent(NEW_EMAIL);
    expect(note).toHaveTextContent('עד אז ממשיכים להתחבר עם הכתובת הנוכחית');
    expect(note).toHaveTextContent('שינוי סיסמה או ניתוק מכשירים מבטלים את הקישור');
    expect(announcement()).toHaveTextContent(`נשלח קישור אישור אל ${NEW_EMAIL}`);
    // The row still shows the address that signs in, and the form is gone with the focus back.
    expect(inPage().getByText(EMAIL)).toBeInTheDocument();
    expect(screen.queryByLabelText('כתובת חדשה')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('shows a change that was already waiting when the page opened', async () => {
    await ready({ pendingEmail: NEW_EMAIL });
    expect(inPage().getByText(/שלחנו קישור אישור אל/)).toHaveTextContent(NEW_EMAIL);
  });

  it('refuses an empty form without asking the API, and puts the focus on the first field', async () => {
    const client = await ready();
    await userEvent.click(trigger());

    await userEvent.click(send());

    expect(client.requestEmailChange).not.toHaveBeenCalled();
    expect(field('כתובת חדשה')).toHaveAccessibleDescription('נא להזין כתובת אימייל');
    expect(field('סיסמה נוכחית')).toBeInvalid();
    expect(field('כתובת חדשה')).toHaveFocus();
  });

  it('refuses a malformed address and the address the account has, in any case', async () => {
    const client = await ready();
    await userEvent.click(trigger());

    await fill('not-an-address');
    await userEvent.click(send());
    expect(field('כתובת חדשה')).toHaveAccessibleDescription('כתובת האימייל אינה תקינה');

    await userEvent.clear(field('כתובת חדשה'));
    await paste('כתובת חדשה', EMAIL.toUpperCase());
    await userEvent.click(send());
    expect(field('כתובת חדשה')).toHaveAccessibleDescription('זו כבר כתובת האימייל של החשבון');
    expect(client.requestEmailChange).not.toHaveBeenCalled();
  });

  it('takes a mistake away as soon as the field is edited', async () => {
    await ready();
    await userEvent.click(trigger());
    await userEvent.click(send());
    expect(field('כתובת חדשה')).toBeInvalid();

    await userEvent.type(field('כתובת חדשה'), 'a');

    // (Not `toBeInvalid`: it also asks the browser, which finds "a" is no address.)
    expect(field('כתובת חדשה')).not.toHaveAttribute('aria-invalid', 'true');
    expect(field('סיסמה נוכחית')).toHaveAttribute('aria-invalid', 'true');
  });

  it('submits once when Enter is pressed twice, and holds the form meanwhile', async () => {
    let finish: ((address: string) => void) | undefined;
    const client = await ready({
      configure: (c) =>
        c.requestEmailChange.mockReturnValue(
          new Promise<string>((resolve) => {
            finish = resolve;
          }),
        ),
    });
    await userEvent.click(trigger());
    await fill();

    await userEvent.keyboard('{Enter}{Enter}');

    expect(client.requestEmailChange).toHaveBeenCalledTimes(1);
    expectFieldLocked(field('כתובת חדשה'));
    expectFieldLocked(field('סיסמה נוכחית'));
    expectUnavailable(send());
    // Escape does not abandon a request that is on its way.
    await userEvent.keyboard('{Escape}');
    expect(screen.getByLabelText('כתובת חדשה')).toBeInTheDocument();

    finish?.(NEW_EMAIL);
    await waitFor(() => expect(screen.queryByLabelText('כתובת חדשה')).not.toBeInTheDocument());
  });

  it('says the password is wrong, in its field, and keeps what was typed', async () => {
    await ready({
      configure: (c) =>
        c.requestEmailChange.mockRejectedValue(
          new ApiError(400, 'INCORRECT_PASSWORD', 'The current password is incorrect'),
        ),
    });
    await userEvent.click(trigger());
    await fill();

    await userEvent.click(send());

    await waitFor(() =>
      expect(field('סיסמה נוכחית')).toHaveAccessibleDescription('הסיסמה הנוכחית שגויה'),
    );
    expect(field('סיסמה נוכחית')).toHaveFocus();
    expect(field('כתובת חדשה')).toHaveValue(NEW_EMAIL);
    expectAvailable(send());
  });

  it('says the address is taken, in its field', async () => {
    await ready({
      configure: (c) =>
        c.requestEmailChange.mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'taken')),
    });
    await userEvent.click(trigger());
    await fill();

    await userEvent.click(send());

    await waitFor(() =>
      expect(field('כתובת חדשה')).toHaveAccessibleDescription('כבר קיים חשבון עם האימייל הזה'),
    );
    expect(field('כתובת חדשה')).toHaveFocus();
  });

  it('puts an address the API refuses on its own field', async () => {
    await ready({
      configure: (c) =>
        c.requestEmailChange.mockRejectedValue(
          new ApiError(400, 'VALIDATION_ERROR', 'Invalid', [{ path: 'newEmail', message: 'x' }]),
        ),
    });
    await userEvent.click(trigger());
    await fill();

    await userEvent.click(send());

    await waitFor(() => expect(field('כתובת חדשה')).toBeInvalid());
  });

  it.each([
    ['EMAIL_CHANGE_COOLDOWN', 429, 'נשלח קישור לפני פחות מדקה'],
    ['EMAIL_NOT_SENT', 503, 'לא הצלחנו לשלוח את האימייל'],
    ['ACCOUNT_LOCKED', 429, 'יותר מדי ניסיונות כושלים'],
  ])('says %s at the top of the form, and keeps it open', async (code, status, text) => {
    await ready({
      configure: (c) => c.requestEmailChange.mockRejectedValue(new ApiError(status, code, 'x')),
    });
    await userEvent.click(trigger());
    await fill();

    await userEvent.click(send());

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(field('כתובת חדשה')).toHaveValue(NEW_EMAIL);
    expect(screen.queryByText(/שלחנו קישור אישור אל/)).not.toBeInTheDocument();
  });

  it('says so when there is no connection', async () => {
    await ready({ configure: (c) => c.requestEmailChange.mockRejectedValue(new NetworkError()) });
    await userEvent.click(trigger());
    await fill();

    await userEvent.click(send());

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
  });

  it('asks a Google-only account to add a password first, and offers no form', async () => {
    await ready({ password: false });

    expect(screen.queryByRole('button', { name: 'החלפת כתובת' })).not.toBeInTheDocument();
    expect(inPage().getByText(/צריך קודם להוסיף סיסמה/)).toBeInTheDocument();
  });

  describe('with two-factor on', () => {
    const open = async (configure?: Options['configure']) => {
      const client = await ready({
        user: twoFactorUser(),
        configure: (c) => {
          withTwoFactor(c);
          configure?.(c);
        },
      });
      await userEvent.click(trigger());
      return client;
    };

    it('asks for the code, and sends it without spaces', async () => {
      const client = await open();
      await fill();
      await paste('קוד אימות', '123 456');

      await userEvent.click(send());

      expect(client.requestEmailChange).toHaveBeenCalledExactlyOnceWith(
        NEW_EMAIL,
        PASSWORD,
        '123456',
      );
    });

    it('refuses a missing code without asking the API', async () => {
      const client = await open();
      await fill();

      await userEvent.click(send());

      expect(client.requestEmailChange).not.toHaveBeenCalled();
      expect(field('קוד אימות')).toHaveAccessibleDescription(
        expect.stringContaining('נא להזין את הקוד מהאפליקציה'),
      );
    });

    it('takes a backup code after the switch', async () => {
      const client = await open();
      await fill();
      await userEvent.click(form().getByRole('button', { name: /אין לך את הטלפון/ }));
      await paste('קוד גיבוי', 'abcde-fghjk');

      await userEvent.click(send());

      expect(client.requestEmailChange).toHaveBeenCalledExactlyOnceWith(
        NEW_EMAIL,
        PASSWORD,
        'abcde-fghjk',
      );
    });

    it('asks for the next code when the mail did not leave: the one typed is spent', async () => {
      await open((c) =>
        c.requestEmailChange.mockRejectedValue(new ApiError(503, 'EMAIL_NOT_SENT', 'not sent')),
      );
      await fill();
      await paste('קוד אימות', '123456');

      await userEvent.click(send());

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'לא הצלחנו לשלוח את האימייל. נסו שוב בעוד רגע, עם הקוד הבא מהאפליקציה',
      );
      expect(field('קוד אימות')).toHaveValue('');
      expect(field('כתובת חדשה')).toHaveValue(NEW_EMAIL);
    });

    it('puts a refused code on its own field', async () => {
      await open((c) =>
        c.requestEmailChange.mockRejectedValue(
          new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'wrong'),
        ),
      );
      await fill();
      await paste('קוד אימות', '123456');

      await userEvent.click(send());

      await waitFor(() => expect(field('קוד אימות')).toBeInvalid());
      expect(field('קוד אימות')).toHaveFocus();
    });
  });
});
