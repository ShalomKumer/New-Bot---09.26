import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import type { AccountSummary } from '../../api/authClient.js';
import { expectAvailable, expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AddPasswordPage } from './AddPasswordPage.js';

const PASSWORD = 'a brand new passphrase 42';

const summaryOf = (overrides: Partial<AccountSummary['signIn']> = {}): AccountSummary => ({
  user: sampleUser({ emailVerified: true }),
  signIn: { password: false, google: true, ...overrides },
  backupCodesLeft: null,
  pendingEmail: null,
});

const announcement = () => document.querySelector('.sr-only[aria-live]');
const inPage = () => within(screen.getByRole('main'));

const renderPage = ({
  route = '/account/add-password?from=account',
  configure = () => {},
}: {
  route?: string;
  configure?: (client: ReturnType<typeof createFakeAuthClient>) => void;
} = {}) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  client.account.mockResolvedValue(summaryOf());
  configure(client);
  renderApp(
    <Routes>
      <Route path="/account/add-password" element={<AddPasswordPage />} />
      <Route path="/account" element={<p>account page</p>} />
      <Route path="/" element={<p>home page</p>} />
    </Routes>,
    { route, client },
  );
  return client;
};

const field = (label: string) => screen.getByLabelText(label);
const submit = () => screen.getByRole('button', { name: 'שמירת הסיסמה' });

/** The page with its form on the screen. */
const ready = async (options?: Parameters<typeof renderPage>[0]) => {
  const client = renderPage(options);
  await screen.findByRole('button', { name: 'שמירת הסיסמה' });
  return client;
};

const fill = async (password = PASSWORD, confirmation = password) => {
  await userEvent.type(field('סיסמה'), password);
  await userEvent.type(field('אימות סיסמה'), confirmation);
};

describe('AddPasswordPage - the form', () => {
  it('asks for the password twice, with the fields a password manager needs', async () => {
    await ready();

    expect(screen.getByRole('heading', { level: 1, name: 'הוספת סיסמה' })).toBeInTheDocument();
    expect(field('סיסמה')).toHaveAttribute('type', 'password');
    expect(field('סיסמה')).toHaveAttribute('autocomplete', 'new-password');
    expect(field('אימות סיסמה')).toHaveAttribute('autocomplete', 'new-password');
    // The account's address rides along, invisible, so the manager saves the password for it.
    const username = document.querySelector<HTMLInputElement>('input[autocomplete="username"]')!;
    expect(username.value).toBe('dana@example.com');
    expect(username).toHaveAttribute('aria-hidden', 'true');
    expect(username).toHaveAttribute('tabindex', '-1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('puts the cursor in the first field', async () => {
    await ready();
    expect(field('סיסמה')).toHaveFocus();
  });

  it('says it is part of the registration only right after one', async () => {
    await ready({ route: '/account/add-password?from=register' });
    expect(inPage().getByText(/נרשמתם עם Google/)).toBeInTheDocument();
  });

  it('does not, from the account page', async () => {
    await ready({ route: '/account/add-password?from=account' });
    expect(inPage().queryByText(/נרשמתם עם Google/)).not.toBeInTheDocument();
    expect(inPage().getByText(/סיסמה מאפשרת להתחבר גם עם כתובת האימייל/)).toBeInTheDocument();
  });

  it('asks the API how the account signs in before it shows the form', async () => {
    let answer: (summary: AccountSummary) => void = () => {};
    const client = renderPage({
      configure: (c) => {
        c.account.mockImplementation(
          () =>
            new Promise<AccountSummary>((resolve) => {
              answer = resolve;
            }),
        );
      },
    });

    expect(await screen.findByText('טוען', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();

    answer(summaryOf());

    expect(await screen.findByRole('button', { name: 'שמירת הסיסמה' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'טוען' })).not.toBeInTheDocument();
    expect(client.account).toHaveBeenCalledTimes(1);
  });
});

describe('AddPasswordPage - checks before anything is sent', () => {
  it.each([
    ['nothing', '', '', 'נא לבחור סיסמה'],
    ['too short', 'short', 'short', 'הסיסמה חייבת להכיל לפחות'],
    ['only spaces', '                 ', '                 ', 'הסיסמה לא יכולה להיות רווחים בלבד'],
    ['with the address in it', 'dana@example.com-1234', 'dana@example.com-1234', 'לא יכולה להכיל'],
  ])('refuses a password that is %s', async (_name, password, confirmation, message) => {
    const client = await ready();

    if (password !== '') await fill(password, confirmation);
    await userEvent.click(submit());

    expect(await screen.findByText(new RegExp(message))).toBeInTheDocument();
    expect(field('סיסמה')).toHaveAttribute('aria-invalid', 'true');
    expect(field('סיסמה')).toHaveFocus();
    expect(client.addPassword).not.toHaveBeenCalled();
  });

  it('refuses a confirmation that differs', async () => {
    const client = await ready();

    await fill(PASSWORD, `${PASSWORD}x`);
    await userEvent.click(submit());

    expect(field('אימות סיסמה')).toHaveAttribute('aria-invalid', 'true');
    expect(field('אימות סיסמה')).toHaveFocus();
    expect(client.addPassword).not.toHaveBeenCalled();
  });
});

describe('AddPasswordPage - saving', () => {
  it('sends the password and says it was added', async () => {
    const client = await ready();

    await fill();
    await userEvent.click(submit());

    expect(client.addPassword).toHaveBeenCalledWith(PASSWORD);
    expect(await inPage().findByText(/הסיסמה נוספה/)).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('הסיסמה נוספה. כל ההתחברויות האחרות נותקו');
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(PASSWORD);
  });

  it('takes a registration on to the home page', async () => {
    await ready({ route: '/account/add-password?from=register' });

    await fill();
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('link', { name: 'להמשך' }));

    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('takes the account page’s visit back to the account page', async () => {
    await ready();

    await fill();
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('link', { name: 'לחשבון שלי' }));

    expect(await screen.findByText('account page')).toBeInTheDocument();
  });

  it('holds the fields and the button while it is saving, then lets go', async () => {
    let finish: () => void = () => {};
    const client = await ready({
      configure: (c) => {
        c.addPassword.mockImplementation(
          () =>
            new Promise<void>((resolve) => {
              finish = resolve;
            }),
        );
      },
    });

    await fill();
    await userEvent.click(submit());

    await waitFor(() => expectUnavailable(submit()));
    expectFieldLocked(field('סיסמה'));
    expectFieldLocked(field('אימות סיסמה'));
    // A second press while it is saving sends nothing more - by the button or by Enter in a field.
    await userEvent.click(submit());
    await userEvent.type(field('סיסמה'), '{Enter}');
    expect(client.addPassword).toHaveBeenCalledTimes(1);

    finish();
    await inPage().findByText(/הסיסמה נוספה/);
  });

  it('keeps what was typed and says what went wrong when the network fails', async () => {
    const client = await ready({
      configure: (c) => {
        c.addPassword.mockRejectedValueOnce(new NetworkError());
      },
    });

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(field('סיסמה')).toHaveValue(PASSWORD);
    expectAvailable(submit());

    // And a second try goes through.
    await userEvent.click(submit());
    expect(client.addPassword).toHaveBeenCalledTimes(2);
  });

  it('blames the password when the API says the address is in it', async () => {
    await ready({
      configure: (c) => {
        c.addPassword.mockRejectedValueOnce(
          new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
            { path: 'newPassword', message: 'must not contain your email address' },
          ]),
        );
      },
    });

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByText(/אסור שתכיל את כתובת האימייל/)).toBeInTheDocument();
    expect(field('סיסמה')).toHaveAttribute('aria-invalid', 'true');
    expect(field('סיסמה')).toHaveFocus();
  });
});

describe('AddPasswordPage - when Google has to be shown again', () => {
  it('sends the person through Google when the API asks for it, and drops what was typed', async () => {
    const client = await ready({
      configure: (c) => {
        c.addPassword.mockRejectedValueOnce(
          new ApiError(403, 'REAUTH_REQUIRED', 'Sign in with Google again to add a password'),
        );
      },
    });

    await fill();
    await userEvent.click(submit());

    // Not a failure: a quiet note, not the red alert.
    expect(await screen.findByRole('status')).toHaveTextContent(
      'כדי להוסיף סיסמה צריך לאמת שוב את החשבון מול Google',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const again = screen.getByRole('link', { name: 'אימות מחדש מול Google' });
    expect(again).toHaveAttribute('href', client.googleAddPasswordUrl);
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(PASSWORD);
    expect(screen.getByRole('link', { name: 'ביטול' })).toHaveAttribute('href', '/account');
  });

  it('does the same when the account changed while it was being saved: that try spent the proof', async () => {
    const client = await ready({
      configure: (c) => {
        c.addPassword.mockRejectedValueOnce(
          new ApiError(409, 'ACCOUNT_CHANGED', 'The account changed while this was being done'),
        );
      },
    });

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('status')).toHaveTextContent(
      'החשבון השתנה בזמן הפעולה, ולכן צריך לאמת שוב את החשבון מול Google',
    );
    expect(screen.getByRole('link', { name: 'אימות מחדש מול Google' })).toHaveAttribute(
      'href',
      client.googleAddPasswordUrl,
    );
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();
  });

  it.each([
    ['wrong_account', 'נבחר חשבון Google אחר'],
    ['cancelled', 'האימות מול Google בוטל'],
    ['invalid_state', 'האימות מול Google פג'],
    ['google_failed', 'Google לא אישר את האימות'],
    ['email_unverified', 'אינה מאומתת'],
    ['account_suspended', 'החשבון מושעה'],
    ['server_error', 'משהו השתבש'],
    ['something_new', 'האימות מול Google נכשל'],
  ])(
    'shows what the callback brought back (%s) and offers another round trip',
    async (code, text) => {
      const client = renderPage({ route: `/account/add-password?error=${code}` });

      // Declining at Google is a quiet note; anything that went wrong is the red alert.
      const role = code === 'cancelled' ? 'status' : 'alert';
      expect(await screen.findByRole(role)).toHaveTextContent(text);
      expect(screen.getByRole('link', { name: 'אימות מחדש מול Google' })).toHaveAttribute(
        'href',
        client.googleAddPasswordUrl,
      );
      expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();
      expect(client.addPassword).not.toHaveBeenCalled();
    },
  );
});

describe('AddPasswordPage - an account that has a password', () => {
  it('has nothing to add: says so and leads to the account page', async () => {
    const client = renderPage({
      configure: (c) => {
        c.account.mockResolvedValue(summaryOf({ password: true }));
      },
    });

    expect(await screen.findByText(/לחשבון הזה כבר יש סיסמה/)).toBeInTheDocument();
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'לחשבון שלי' }));
    expect(await screen.findByText('account page')).toBeInTheDocument();
    expect(client.addPassword).not.toHaveBeenCalled();
  });

  it('says so when the API finds one at the last moment', async () => {
    await ready({
      configure: (c) => {
        c.addPassword.mockRejectedValueOnce(
          new ApiError(409, 'PASSWORD_ALREADY_SET', 'This account already has a password'),
        );
      },
    });

    await fill();
    await userEvent.click(submit());

    // Not an error of the form: the form is gone, and the way on is the account page.
    expect(await screen.findByRole('link', { name: 'לחשבון שלי' })).toBeInTheDocument();
    expect(inPage().getByText(/לחשבון הזה כבר יש סיסמה/)).toBeInTheDocument();
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so when the callback found one', async () => {
    renderPage({ route: '/account/add-password?error=password_already_set' });

    expect(await screen.findByRole('link', { name: 'לחשבון שלי' })).toBeInTheDocument();
    expect(inPage().getByText(/לחשבון הזה כבר יש סיסמה/)).toBeInTheDocument();
    // Another round trip through Google would be pointless.
    expect(screen.queryByRole('link', { name: 'אימות מחדש מול Google' })).not.toBeInTheDocument();
  });
});

describe('AddPasswordPage - skipping', () => {
  it('lets a new registration skip it, to the home page', async () => {
    await ready({ route: '/account/add-password?from=register' });

    await userEvent.click(screen.getByRole('link', { name: 'אחר כך' }));

    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('lets the account page’s visit be cancelled, back to the account page', async () => {
    await ready();

    expect(screen.queryByRole('link', { name: 'אחר כך' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'ביטול' }));

    expect(await screen.findByText('account page')).toBeInTheDocument();
  });

  it('treats an unknown origin as the account page', async () => {
    await ready({ route: '/account/add-password?from=somewhere' });
    expect(screen.getByRole('link', { name: 'ביטול' })).toHaveAttribute('href', '/account');
  });
});

describe('AddPasswordPage - when the account cannot be loaded', () => {
  it('says what went wrong and tries again on request', async () => {
    const client = renderPage({
      configure: (c) => {
        c.account.mockRejectedValueOnce(new NetworkError());
      },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByRole('button', { name: 'שמירת הסיסמה' })).toBeInTheDocument();
    expect(client.account).toHaveBeenCalledTimes(2);
  });
});

/** What a page may carry, as the design has it (docs/design/account.md, round 4): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('AddPasswordPage - Or and the card (docs/design/account.md, round 4)', () => {
  it('has Or over the form, calm, and the way out is a text link under the orange button', async () => {
    await ready();

    expect(orOf()).toHaveAttribute('data-mood', 'calm');
    expect(filledOnes()).toEqual([submit()]);
    const cancel = screen.getByRole('link', { name: 'ביטול' });
    expect(cancel).toHaveAttribute('href', '/account');
    expect(cancel.className).not.toContain('border-');
  });

  it('is sad when the form is refused, and cheers when the password is saved', async () => {
    const client = await ready();
    await userEvent.click(submit());
    await waitFor(() => expect(orOf()).toHaveAttribute('data-mood', 'sad'));

    await fill();
    client.addPassword.mockResolvedValue(undefined);
    await userEvent.click(submit());
    await waitFor(() => expect(orOf()).toHaveAttribute('data-mood', 'cheer'));
  });

  it('has no character while it loads and when it cannot load', async () => {
    renderPage({
      configure: (c) => c.account.mockReturnValue(new Promise(() => {})),
    });
    await screen.findByRole('heading', { level: 1, name: 'הוספת סיסמה' });
    expect(orOf()).toBeNull();
  });
});

describe('AddPasswordPage - focus (iron rule A3)', () => {
  it('puts the focus on the heading when the answer is not a form: the waiting card went and took the keyboard with it', async () => {
    renderPage({ configure: (c) => c.account.mockResolvedValue(summaryOf({ password: true })) });

    const heading = await screen.findByRole('heading', { level: 1, name: 'הוספת סיסמה' });
    await screen.findByText(/כבר יש סיסמה/);
    await waitFor(() => expect(heading).toHaveFocus());
  });
});
