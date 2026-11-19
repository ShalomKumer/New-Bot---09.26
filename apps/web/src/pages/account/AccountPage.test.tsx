import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import type { AccountSummary } from '../../api/authClient.js';
import { expectAvailable, expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AccountPage } from './AccountPage.js';

const EMAIL = 'dana@example.com';
const CURRENT = 'correct horse battery staple';
const NEXT = 'a brand new passphrase 42';

const announcement = () => document.querySelector('.sr-only[aria-live]');
// The page's notes and the announcer say the same sentence: look inside the page's own content.
const inPage = () => within(screen.getByRole('main'));

const summaryOf = (overrides: Partial<AccountSummary['signIn']> = {}): AccountSummary => ({
  user: sampleUser({ emailVerified: true }),
  signIn: { password: true, google: false, ...overrides },
  backupCodesLeft: null,
  pendingEmail: null,
});

const renderPage = (
  configure: (client: ReturnType<typeof createFakeAuthClient>) => void = () => {},
  route = '/account',
) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  client.account.mockResolvedValue(summaryOf());
  configure(client);
  renderApp(
    <Routes>
      <Route
        path="/account"
        element={
          <>
            <AccountPage />
            <Address />
          </>
        }
      />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route, client },
  );
  return client;
};

/** The address the router is at, in the page, so a test can read what choosing a tab wrote there. */
const Address = () => {
  const location = useLocation();
  return <output aria-label="הכתובת">{`${location.pathname}${location.search}`}</output>;
};

/** The page, once its data has arrived. */
const ready = async (configure?: Parameters<typeof renderPage>[0]) => {
  const client = renderPage(configure);
  await screen.findByRole('heading', { level: 2, name: 'פרטים' });
  return client;
};

describe('AccountPage', () => {
  it('shows a spinner, then the account in its parts', async () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'החשבון שלי' })).toBeInTheDocument();
    // The waiting state is a status region from the first frame; its word follows a moment later.
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);

    expect(await screen.findByRole('heading', { level: 2, name: 'פרטים' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'סיסמה' })).toBeInTheDocument();
    // The cards of the other two tabs are in the page, hidden until their tab is chosen.
    for (const name of ['מכשירים מחוברים', 'אימות דו-שלבי', 'המידע שלי', 'מחיקת החשבון']) {
      expect(screen.queryByRole('heading', { level: 2, name })).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name, hidden: true })).toBeInTheDocument();
    }
    // The devices load on their own, after the rest of the page: wait for them too.
    await waitFor(() =>
      expect(screen.queryByText('טוען', { selector: '[role="status"]' })).not.toBeInTheDocument(),
    );
    expect(document.title).toBe('החשבון שלי · מסחר אוטומטי');
  });

  it('says what went wrong when the account cannot be loaded, and tries again on request', async () => {
    const client = renderPage((c) => {
      c.account.mockRejectedValueOnce(new NetworkError());
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(screen.queryByRole('heading', { level: 2, name: 'פרטים' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'פרטים' })).toBeInTheDocument();
    expect(client.account).toHaveBeenCalledTimes(2);
  });

  it('sends an account that is not verified on to verification', async () => {
    renderPage((c) => {
      c.account.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email'));
    });

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('loads the account once, however many times the user changes', async () => {
    const client = await ready();
    client.updateDisplayName.mockResolvedValue(
      sampleUser({ displayName: 'דנה כהן', emailVerified: true }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));
    await waitFor(() => expect(client.updateDisplayName).toHaveBeenCalled());

    expect(client.account).toHaveBeenCalledTimes(1);
  });
});

describe('details', () => {
  it('shows the address and the name', async () => {
    await ready();

    const details = within(screen.getByRole('region', { name: 'פרטים' }));
    expect(details.getByText(EMAIL)).toHaveAttribute('dir', 'ltr');
    expect(details.getByText('דנה')).toBeInTheDocument();
    // The button says what it renames: a reader announces the current name after it.
    expect(screen.getByRole('button', { name: 'שינוי שם' })).toHaveAccessibleDescription('דנה');
  });

  it('renames in place: the field has the current name and the focus, and it comes back to the button', async () => {
    const client = await ready((c) => {
      c.updateDisplayName.mockResolvedValue(
        sampleUser({ displayName: 'דנה כהן', emailVerified: true }),
      );
    });

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    const field = screen.getByLabelText('שם חדש');
    expect(field).toHaveValue('דנה');
    expect(field).toHaveFocus();

    await userEvent.clear(field);
    await userEvent.type(field, '  דנה כהן ');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(client.updateDisplayName).toHaveBeenCalledExactlyOnceWith('דנה כהן');
    await waitFor(() => expect(screen.queryByLabelText('שם חדש')).not.toBeInTheDocument());
    expect(
      within(screen.getByRole('region', { name: 'פרטים' })).getByText('דנה כהן'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'שינוי שם' })).toHaveFocus();
    expect(announcement()).toHaveTextContent('השם נשמר');
    // The name in the bar follows: it is the same user.
    expect(screen.getByRole('link', { name: 'החשבון של דנה כהן' })).toBeInTheDocument();
  });

  it('saves with Enter, once', async () => {
    const client = await ready((c) => {
      c.updateDisplayName.mockResolvedValue(
        sampleUser({ displayName: 'דנה כהן', emailVerified: true }),
      );
    });

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.type(screen.getByLabelText('שם חדש'), ' כהן{Enter}{Enter}');

    await waitFor(() => expect(client.updateDisplayName).toHaveBeenCalled());
    expect(client.updateDisplayName).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Escape in the field', async () => userEvent.keyboard('{Escape}')],
    [
      'the cancel button',
      async () => userEvent.click(screen.getByRole('button', { name: 'ביטול' })),
    ],
  ])('leaves the name alone on %s, and hands the focus back', async (_label, cancel) => {
    const client = await ready();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.type(screen.getByLabelText('שם חדש'), ' משהו אחר');
    await cancel();

    expect(client.updateDisplayName).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('שם חדש')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'פרטים' })).getByText('דנה')).toBeVisible();
    expect(screen.getByRole('button', { name: 'שינוי שם' })).toHaveFocus();
  });

  it.each([
    ['empty', '', 'נא להזין שם'],
    ['one character', 'ד', 'השם חייב להכיל 2 עד 80 תווים'],
    ['too long', 'ד'.repeat(81), 'השם חייב להכיל 2 עד 80 תווים'],
  ])('refuses a name that is %s without asking the API', async (_label, name, message) => {
    const client = await ready();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    const field = screen.getByLabelText('שם חדש');
    await userEvent.clear(field);
    if (name !== '') await userEvent.paste(name);
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(field).toHaveAccessibleDescription(message);
    expect(field).toHaveFocus();
    expect(client.updateDisplayName).not.toHaveBeenCalled();
  });

  it('keeps the field open with the reason when saving fails', async () => {
    const client = await ready((c) => {
      c.updateDisplayName.mockRejectedValue(new NetworkError());
    });

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.type(screen.getByLabelText('שם חדש'), ' כהן');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    const field = await screen.findByLabelText('שם חדש');
    expect(field).toHaveAccessibleDescription('אין חיבור לשרת. בדקו את החיבור ונסו שוב');
    expect(field).toHaveValue('דנה כהן');
    expect(client.updateDisplayName).toHaveBeenCalledTimes(1);
  });

  it('says the rule when the API refuses a name the page had accepted', async () => {
    await ready((c) => {
      c.updateDisplayName.mockRejectedValue(
        new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
          { path: 'displayName', message: 'too short' },
        ]),
      );
    });

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.type(screen.getByLabelText('שם חדש'), ' כהן');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    const field = await screen.findByLabelText('שם חדש');
    await waitFor(() => expect(field).toHaveAccessibleDescription('השם חייב להכיל 2 עד 80 תווים'));
    expect(field).toHaveFocus();
  });

  it('holds the field and the buttons while it saves', async () => {
    let finish: (() => void) | undefined;
    await ready((c) => {
      c.updateDisplayName.mockReturnValue(
        new Promise((resolve) => {
          finish = () => resolve(sampleUser({ displayName: 'דנה כהן', emailVerified: true }));
        }),
      );
    });

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.type(screen.getByLabelText('שם חדש'), ' כהן');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expectFieldLocked(screen.getByLabelText('שם חדש'));
    expectUnavailable(screen.getByRole('button', { name: 'שמירה' }));
    expectUnavailable(screen.getByRole('button', { name: 'ביטול' }));

    finish?.();
    await waitFor(() => expect(screen.queryByLabelText('שם חדש')).not.toBeInTheDocument());
  });
});

describe('password', () => {
  const field = (label: string) => screen.getByLabelText(label);
  const submit = () => screen.getByRole('button', { name: 'שינוי סיסמה' });

  /** Pasted, not typed: a keystroke at a time through jsdom is slow, and the keys are not the point. */
  const paste = async (label: string, text: string) => {
    if (text === '') return;
    await userEvent.click(field(label));
    await userEvent.paste(text);
  };

  const fill = async (current = CURRENT, next = NEXT, confirmation = next) => {
    await paste('סיסמה נוכחית', current);
    await paste('סיסמה חדשה', next);
    await paste('אימות סיסמה חדשה', confirmation);
  };

  it('asks for the current password and the new one twice, and tells password managers which is which', async () => {
    await ready();

    expect(field('סיסמה נוכחית')).toHaveAttribute('autocomplete', 'current-password');
    expect(field('סיסמה חדשה')).toHaveAttribute('autocomplete', 'new-password');
    expect(field('אימות סיסמה חדשה')).toHaveAttribute('autocomplete', 'new-password');
    expect(field('סיסמה חדשה')).toHaveAccessibleDescription('לפחות 10 תווים');

    // The account's address, for the password manager only: not reachable by keyboard or reader.
    const username = document.querySelector<HTMLInputElement>('input[autocomplete="username"]');
    expect(username).toHaveValue(EMAIL);
    expect(username).toHaveAttribute('readonly');
    expect(username).toHaveAttribute('tabindex', '-1');
    expect(username).toHaveAttribute('aria-hidden', 'true');
  });

  it('changes the password, empties the form, and says what else happened', async () => {
    const client = await ready();

    await fill();
    await userEvent.click(submit());

    expect(client.changePassword).toHaveBeenCalledExactlyOnceWith(CURRENT, NEXT);
    expect(await inPage().findByText(/הסיסמה שונתה/)).toHaveTextContent(
      'הסיסמה שונתה. כל המכשירים האחרים נותקו, והדפדפן הזה נשאר מחובר.',
    );
    expect(announcement()).toHaveTextContent('הסיסמה שונתה');
    for (const label of ['סיסמה נוכחית', 'סיסמה חדשה', 'אימות סיסמה חדשה']) {
      expect(field(label)).toHaveValue('');
    }
    // The user is still signed in: this is not a sign-out.
    expect(client.logout).not.toHaveBeenCalled();
    expectAvailable(submit());
  });

  it('takes the note away as soon as the user starts on another change', async () => {
    await ready();
    await fill();
    await userEvent.click(submit());
    await inPage().findByText(/הסיסמה שונתה/);

    await userEvent.type(field('סיסמה נוכחית'), 'x');

    expect(inPage().queryByText(/הסיסמה שונתה/)).not.toBeInTheDocument();
  });

  it('submits once when Enter is pressed twice, and holds the form meanwhile', async () => {
    let finish: (() => void) | undefined;
    const client = await ready((c) => {
      c.changePassword.mockReturnValue(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );
    });

    await fill();
    await userEvent.keyboard('{Enter}{Enter}');

    expect(client.changePassword).toHaveBeenCalledTimes(1);
    expectFieldLocked(field('סיסמה נוכחית'));
    expectFieldLocked(field('סיסמה חדשה'));
    expectUnavailable(submit());
    expect(field('אימות סיסמה חדשה')).toHaveFocus();

    finish?.();
    await waitFor(() => expectAvailable(submit()));
  });

  it('refuses an empty form without asking the API, and puts the focus on the first field', async () => {
    const client = await ready();

    await userEvent.click(submit());

    expect(field('סיסמה נוכחית')).toHaveAccessibleDescription('נא להזין סיסמה');
    // The field's hint stays beside its error (the DNA's field keeps both), so the description holds the error and the hint.
    expect(field('סיסמה חדשה')).toHaveAccessibleDescription(
      expect.stringContaining('נא לבחור סיסמה'),
    );
    expect(field('אימות סיסמה חדשה')).toHaveAccessibleDescription('נא להזין את הסיסמה שוב');
    expect(field('סיסמה נוכחית')).toHaveFocus();
    expect(client.changePassword).not.toHaveBeenCalled();
  });

  it.each([
    ['too short', NEXT.slice(0, 5), 'הסיסמה חייבת להכיל לפחות 10 תווים'],
    ['only spaces', ' '.repeat(12), 'הסיסמה לא יכולה להיות רווחים בלבד'],
    ['containing the address', `my ${EMAIL} pass`, 'הסיסמה לא יכולה להכיל את כתובת האימייל'],
    ['the same as the current one', CURRENT, 'הסיסמה החדשה זהה לנוכחית'],
  ])('refuses a new password that is %s', async (_label, next, message) => {
    const client = await ready();

    await fill(CURRENT, next);
    await userEvent.click(submit());

    expect(field('סיסמה חדשה')).toHaveAccessibleDescription(expect.stringContaining(message));
    expect(field('סיסמה חדשה')).toHaveFocus();
    expect(client.changePassword).not.toHaveBeenCalled();
  });

  it('refuses a confirmation that differs', async () => {
    const client = await ready();

    await fill(CURRENT, NEXT, `${NEXT} but different`);
    await userEvent.click(submit());

    expect(field('אימות סיסמה חדשה')).toHaveAccessibleDescription('הסיסמאות אינן תואמות');
    expect(client.changePassword).not.toHaveBeenCalled();
  });

  it('says the current password is wrong, in its field, and keeps what was typed', async () => {
    await ready((c) => {
      c.changePassword.mockRejectedValue(
        new ApiError(400, 'INCORRECT_PASSWORD', 'The current password is incorrect'),
      );
    });

    await fill();
    await userEvent.click(submit());

    await waitFor(() =>
      expect(field('סיסמה נוכחית')).toHaveAccessibleDescription('הסיסמה הנוכחית שגויה'),
    );
    expect(field('סיסמה נוכחית')).toHaveFocus();
    expect(field('סיסמה חדשה')).toHaveValue(NEXT);
    expect(inPage().queryByText(/הסיסמה שונתה/)).not.toBeInTheDocument();
    expectAvailable(submit());
  });

  it('puts a refused current password on its own field, with the focus', async () => {
    await ready((c) => {
      c.changePassword.mockRejectedValue(
        new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
          { path: 'currentPassword', message: 'too long' },
        ]),
      );
    });

    await fill();
    await userEvent.click(submit());

    await waitFor(() =>
      expect(field('סיסמה נוכחית')).toHaveAccessibleDescription('הסיסמה הנוכחית אינה תקינה'),
    );
    expect(field('סיסמה נוכחית')).toHaveFocus();
    expect(field('סיסמה חדשה')).not.toHaveAttribute('aria-invalid');
  });

  it('explains a new password the API refuses over the address', async () => {
    await ready((c) => {
      c.changePassword.mockRejectedValue(
        new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
          { path: 'newPassword', message: 'must not contain your email address' },
        ]),
      );
    });

    await fill();
    await userEvent.click(submit());

    await waitFor(() =>
      expect(field('סיסמה חדשה')).toHaveAccessibleDescription(
        expect.stringContaining(
          'הסיסמה החדשה אינה עומדת בדרישות. אסור שתכיל את כתובת האימייל של החשבון',
        ),
      ),
    );
    expect(field('סיסמה חדשה')).toHaveFocus();
  });

  it.each([
    [
      'the account is locked',
      new ApiError(429, 'ACCOUNT_LOCKED', 'Too many failed attempts'),
      'יותר מדי ניסיונות כושלים. נסו שוב בעוד כמה דקות',
    ],
    [
      'the account changed meanwhile',
      new ApiError(409, 'ACCOUNT_CHANGED', 'The account changed'),
      'החשבון השתנה בזמן הפעולה (למשל באיפוס סיסמה). רעננו את הדף ונסו שוב',
    ],
    ['the server cannot be reached', new NetworkError(), 'אין חיבור לשרת. בדקו את החיבור ונסו שוב'],
  ])('says so on top of the form when %s', async (_label, failure, message) => {
    await ready((c) => {
      c.changePassword.mockRejectedValue(failure);
    });

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(field('סיסמה נוכחית')).not.toHaveAttribute('aria-invalid');
    expect(field('סיסמה חדשה')).toHaveValue(NEXT);
  });

  it('has no form for an account that signs in with Google only', async () => {
    await ready((c) => {
      c.account.mockResolvedValue(summaryOf({ password: false, google: true }));
    });

    const section = within(screen.getByRole('region', { name: 'סיסמה' }));
    expect(section.getByText(/נכנס עם Google, ולכן אין לו סיסמה/)).toBeInTheDocument();
    // The two-factor card is where two-factor is explained (and only admins see it).
    expect(section.queryByText(/אימות דו-שלבי/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'שינוי סיסמה' })).not.toBeInTheDocument();
  });

  describe('adding a password to an account that signs in with Google only', () => {
    const googleOnly = (c: ReturnType<typeof createFakeAuthClient>) => {
      c.account.mockResolvedValue(summaryOf({ password: false, google: true }));
    };
    const link = () =>
      within(screen.getByRole('region', { name: 'סיסמה' })).getByRole('link', {
        name: 'הוספת סיסמה',
      });

    const stubNavigation = () => {
      const assign = vi.fn();
      vi.stubGlobal('location', { ...window.location, assign });
      return assign;
    };
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('offers the trip through Google, as a real link', async () => {
      const client = await ready(googleOnly);

      expect(link()).toHaveAttribute('href', client.googleAddPasswordUrl);
    });

    it('renews the session first, then follows the link', async () => {
      const assign = stubNavigation();
      const client = await ready(googleOnly);
      const loads = client.account.mock.calls.length;

      await userEvent.click(link());

      await waitFor(() => expect(assign).toHaveBeenCalledWith(client.googleAddPasswordUrl));
      expect(client.account.mock.calls.length).toBe(loads + 1);
    });

    it('stays here and says what went wrong when the session cannot be renewed', async () => {
      const assign = stubNavigation();
      const client = await ready(googleOnly);
      client.account.mockRejectedValueOnce(new NetworkError());

      await userEvent.click(link());

      expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
      expect(assign).not.toHaveBeenCalled();
    });

    it('starts the trip once, however many times the link is pressed meanwhile', async () => {
      const assign = stubNavigation();
      const client = await ready(googleOnly);
      const loads = client.account.mock.calls.length;
      let renewed: (summary: AccountSummary) => void = () => {};
      client.account.mockImplementationOnce(
        () =>
          new Promise<AccountSummary>((resolve) => {
            renewed = resolve;
          }),
      );

      await userEvent.click(link());
      await userEvent.click(link());
      await userEvent.click(link());
      renewed(summaryOf({ password: false, google: true }));

      await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
      expect(client.account.mock.calls.length).toBe(loads + 1);
    });

    it('can be pressed again after the session could not be renewed', async () => {
      const assign = stubNavigation();
      const client = await ready(googleOnly);
      client.account.mockRejectedValueOnce(new NetworkError());

      await userEvent.click(link());
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      await userEvent.click(link());

      await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    });

    it('lets a modified click (a new tab) take the link as it is', async () => {
      const assign = stubNavigation();
      await ready(googleOnly);

      // The browser follows the link itself (jsdom cannot): stop it after the page has had its say,
      // and note whether the page had already taken the click over.
      const takenOver: boolean[] = [];
      const stopNavigation = (event: Event) => {
        takenOver.push(event.defaultPrevented);
        event.preventDefault();
      };
      document.addEventListener('click', stopNavigation);
      try {
        fireEvent.click(link(), { ctrlKey: true });
        fireEvent.click(link(), { metaKey: true });
        fireEvent.click(link(), { shiftKey: true });
        fireEvent.click(link(), { altKey: true });
        fireEvent.click(link(), { button: 1 });
      } finally {
        document.removeEventListener('click', stopNavigation);
      }

      expect(takenOver).toEqual([false, false, false, false, false]);
      expect(assign).not.toHaveBeenCalled();
    });

    it('offers nothing of the sort to an account that has a password', async () => {
      await ready();
      expect(screen.queryByRole('link', { name: 'הוספת סיסמה' })).not.toBeInTheDocument();
    });
  });
});

describe('other devices', () => {
  // The devices are on the second tab.
  const readySecurity = async (configure?: Parameters<typeof renderPage>[0]) => {
    const client = await ready(configure);
    await userEvent.click(screen.getByRole('tab', { name: 'אבטחה' }));
    return client;
  };
  const button = () => screen.getByRole('button', { name: 'ניתוק מכל המכשירים האחרים' });

  it('signs the other devices out and says so', async () => {
    const client = await readySecurity();

    await userEvent.click(button());

    expect(client.signOutOthers).toHaveBeenCalledTimes(1);
    expect(await inPage().findByText(/כל המכשירים האחרים נותקו/)).toHaveTextContent(
      'כל המכשירים האחרים נותקו. הדפדפן הזה נשאר מחובר.',
    );
    expect(announcement()).toHaveTextContent('כל המכשירים האחרים נותקו');
    expect(client.logout).not.toHaveBeenCalled();
    expectAvailable(button());
    expect(button()).toHaveFocus();
  });

  it('holds the button while it works, so a second click does nothing', async () => {
    let finish: (() => void) | undefined;
    const client = await readySecurity((c) => {
      c.signOutOthers.mockReturnValue(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );
    });

    await userEvent.click(button());
    await userEvent.click(button());

    expect(client.signOutOthers).toHaveBeenCalledTimes(1);
    expectUnavailable(button());

    finish?.();
    await waitFor(() => expectAvailable(button()));
  });

  it('says what went wrong, and allows another try', async () => {
    const client = await readySecurity((c) => {
      c.signOutOthers.mockRejectedValueOnce(new NetworkError());
    });

    await userEvent.click(button());
    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(inPage().queryByText(/כל המכשירים האחרים נותקו/)).not.toBeInTheDocument();

    await userEvent.click(button());

    expect(await inPage().findByText(/כל המכשירים האחרים נותקו/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(client.signOutOthers).toHaveBeenCalledTimes(2);
  });
});

describe('the tabs', () => {
  const tab = (name: string) => screen.getByRole('tab', { name });
  const address = () => screen.getByLabelText('הכתובת');

  it('are three, in a strip of their own, and the first is on show', async () => {
    await ready();

    expect(screen.getByRole('tablist', { name: 'אזורי החשבון' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((element) => element.textContent)).toEqual([
      'פרטים וסיסמה',
      'אבטחה',
      'מידע ומחיקה',
    ]);
    expect(tab('פרטים וסיסמה')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'פרטים וסיסמה' })).toBeVisible();
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
  });

  it('open on the one the address names, and on the first for one it does not know', async () => {
    renderPage(undefined, '/account?tab=data');
    await screen.findByRole('heading', { level: 2, name: 'המידע שלי' });
    expect(tab('מידע ומחיקה')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'מחיקת החשבון' })).toBeVisible();
  });

  it('fall back to the first tab for a name that is not one', async () => {
    renderPage(undefined, '/account?tab=billing');

    await screen.findByRole('heading', { level: 2, name: 'פרטים' });
    expect(tab('פרטים וסיסמה')).toHaveAttribute('aria-selected', 'true');
  });

  it('write the choice in the address, replacing the entry, and the first needs no query', async () => {
    await ready();
    expect(address()).toHaveTextContent('/account');

    await userEvent.click(tab('אבטחה'));
    expect(address()).toHaveTextContent('/account?tab=security');
    await userEvent.click(tab('מידע ומחיקה'));
    expect(address()).toHaveTextContent('/account?tab=data');
    await userEvent.click(tab('פרטים וסיסמה'));
    expect(address()).toHaveTextContent(/^\/account$/);
  });

  it('keep what is open in a tab while another is visited, and ask the server for nothing again', async () => {
    const client = await ready();
    await userEvent.click(tab('אבטחה'));
    await userEvent.click(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' }));
    const field = await within(
      screen.getByRole('region', { name: 'אימות דו-שלבי' }),
    ).findByLabelText('סיסמה נוכחית');
    await userEvent.type(field, 'half typed');

    await userEvent.click(tab('פרטים וסיסמה'));
    await userEvent.click(tab('אבטחה'));

    expect(screen.getByDisplayValue('half typed')).toBeVisible();
    expect(client.account).toHaveBeenCalledTimes(1);
  });

  it('are reached with the arrows, and the panel follows', async () => {
    await ready();
    tab('פרטים וסיסמה').focus();

    await userEvent.keyboard('{ArrowLeft}');

    expect(tab('אבטחה')).toHaveFocus();
    expect(screen.getByRole('tabpanel', { name: 'אבטחה' })).toBeVisible();
    expect(address()).toHaveTextContent('/account?tab=security');
  });

  it('each have an index of their cards, with the number of the one being read and its own ids', async () => {
    await ready();

    const nav = screen.getByRole('navigation', { name: 'חלקי החשבון' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['1 פרטים', '2 סיסמה']);
    expect(within(nav).getByRole('button')).toHaveTextContent('קטע 1 מתוך 2');
    expect(document.getElementById('details-1')).not.toBeNull();
    expect(document.getElementById('security-1')).not.toBeNull();
    expect(document.getElementById('data-2')).not.toBeNull();
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('have one h1 and the cards under it at the second level', async () => {
    await ready();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const levels = screen
      .getAllByRole('heading', { hidden: true })
      .map((heading) => heading.tagName);
    expect(levels.filter((tag) => tag === 'H1')).toHaveLength(1);
  });
});
