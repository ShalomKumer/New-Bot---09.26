import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { expectAvailable, expectFieldLocked } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { ResetPasswordPage } from './ResetPasswordPage.js';

const TOKEN = 'a'.repeat(43);
const PASSWORD = 'a brand new passphrase 42';

const announcement = () => document.querySelector('.sr-only[aria-live]');
// The note and the announcer say the same sentence: look inside the page's own content.
const inPage = () => within(screen.getByRole('main'));

const LocationProbe = () => {
  const location = useLocation();
  // Not <output>: its implicit "status" role would collide with the page's own alerts.
  return <span data-testid="location">{location.pathname + location.search + location.hash}</span>;
};

/** Goes back one history entry: if the page had pushed a new one, the token's address is behind it. */
const BackProbe = () => {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      probe-back
    </button>
  );
};

const renderPage = ({
  client = createFakeAuthClient(),
  route = `/reset-password#token=${TOKEN}`,
} = {}) => {
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/forgot-password" element={<p>forgot page</p>} />
      </Routes>
      <LocationProbe />
      <BackProbe />
    </StrictMode>,
    { route, client },
  );
  return client;
};

const passwordField = () => screen.getByLabelText('סיסמה חדשה');
const confirmationField = () => screen.getByLabelText('אימות סיסמה');
const submit = () => screen.getByRole('button', { name: 'שמירת הסיסמה' });
const heading = () => screen.getByRole('heading', { level: 1, name: 'בחירת סיסמה חדשה' });

const fill = async (password = PASSWORD, confirmation = password) => {
  await userEvent.type(passwordField(), password);
  await userEvent.type(confirmationField(), confirmation);
};

describe('ResetPasswordPage', () => {
  it('asks for the new password twice, without showing the link’s token anywhere', async () => {
    renderPage();

    expect(heading()).toBeInTheDocument();
    expect(passwordField()).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmationField()).toHaveAttribute('autocomplete', 'new-password');
    // The token left the address bar (and the history entry) the moment it was read...
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/reset-password$/),
    );
    // ...and is in no field and no text.
    expect(document.body.textContent).not.toContain(TOKEN);
    for (const input of document.querySelectorAll('input'))
      expect(input.value).not.toContain(TOKEN);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('takes the token out of the history entry, not just the address bar', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/reset-password$/),
    );

    // Back must not lead to an address that still holds the token.
    await userEvent.click(screen.getByRole('button', { name: 'probe-back' }));

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/reset-password$/);
  });

  it('ignores a token in the query string: the link never puts it there', () => {
    const client = renderPage({ route: `/reset-password?token=${TOKEN}` });

    expect(screen.getByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(client.resetPassword).not.toHaveBeenCalled();
  });

  it('sets the password with the link’s token, then offers sign-in', async () => {
    const client = renderPage();

    await fill();
    await userEvent.click(submit());

    expect(client.resetPassword).toHaveBeenCalledExactlyOnceWith(TOKEN, PASSWORD);
    expect(await inPage().findByText(/הסיסמה שונתה/)).toHaveTextContent(
      'הסיסמה שונתה. כל ההתחברויות הקודמות לחשבון נותקו.',
    );
    expect(screen.getByRole('link', { name: 'להתחברות' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('סיסמה חדשה')).not.toBeInTheDocument();
    await waitFor(() => expect(heading()).toHaveFocus());
    await waitFor(() => expect(announcement()).toHaveTextContent('הסיסמה שונתה'));
    // Nobody was signed in here, so there is nothing to sign out.
    expect(client.logout).not.toHaveBeenCalled();
  });

  it('stops showing a browser that was signed in as signed in: the API ended that session in its answer', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderPage({ client });
    await screen.findByRole('button', { name: 'התנתקות' });

    await fill();
    await userEvent.click(submit());

    await inPage().findByText(/הסיסמה שונתה/);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument(),
    );
    // The reset's own answer cleared the cookies; a second request to sign out would add nothing.
    expect(client.logout).not.toHaveBeenCalled();
  });

  it('shows the dead end, not a form, when the page is opened without a token', () => {
    const client = renderPage({ route: '/reset-password' });

    expect(screen.getByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(screen.getByRole('link', { name: 'בקשת קישור חדש' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.queryByLabelText('סיסמה חדשה')).not.toBeInTheDocument();
    expect(client.resetPassword).not.toHaveBeenCalled();
    // Landing on a dead end is a page load: nothing steals the focus.
    expect(heading()).not.toHaveFocus();
  });

  it('refuses an empty submit without calling the API, and focuses the first field', async () => {
    const client = renderPage();

    await userEvent.click(submit());

    expect(passwordField()).toHaveAccessibleDescription('נא לבחור סיסמה לפחות 10 תווים');
    expect(confirmationField()).toHaveAccessibleDescription('נא להזין את הסיסמה שוב');
    expect(passwordField()).toHaveFocus();
    expect(client.resetPassword).not.toHaveBeenCalled();
  });

  it('applies the password policy and the confirmation before asking the API', async () => {
    const client = renderPage();

    await fill('short', 'short');
    await userEvent.click(submit());
    expect(passwordField()).toHaveAccessibleDescription(
      'הסיסמה חייבת להכיל לפחות 10 תווים לפחות 10 תווים',
    );

    await userEvent.clear(passwordField());
    await userEvent.clear(confirmationField());
    await fill(PASSWORD, `${PASSWORD}!`);
    await userEvent.click(submit());
    expect(confirmationField()).toHaveAccessibleDescription('הסיסמאות אינן תואמות');
    expect(client.resetPassword).not.toHaveBeenCalled();
  });

  it('tells a spent link from a typo: the form gives way to the way to a new link', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValue(
      new ApiError(400, 'INVALID_RESET_TOKEN', 'invalid link'),
    );

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(screen.getByRole('link', { name: 'בקשת קישור חדש' })).toBeInTheDocument();
    expect(screen.queryByLabelText('סיסמה חדשה')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(PASSWORD);
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it('treats a token the API calls malformed like any other dead link', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'token', message: 'must be a reset token' },
      ]),
    );

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('link', { name: 'בקשת קישור חדש' })).toBeInTheDocument();
  });

  it('explains the one rule only the API can check, and keeps the form for another try', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'password', message: 'must not contain your email address' },
      ]),
    );

    await fill();
    await userEvent.click(submit());

    await waitFor(() =>
      expect(passwordField()).toHaveAccessibleDescription(/אסור שתכיל את כתובת האימייל/),
    );
    expect(passwordField()).toHaveFocus();
    expectAvailable(submit());
  });

  it('keeps what was typed when the server cannot be reached', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValue(new NetworkError());

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(passwordField()).toHaveValue(PASSWORD);
    expect(confirmationField()).toHaveValue(PASSWORD);
    expectAvailable(submit());
  });

  it('sends once when Enter is pressed twice, and holds the fields meanwhile', async () => {
    const client = renderPage();
    let finish: () => void = () => undefined;
    client.resetPassword.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    await fill();

    await userEvent.keyboard('{Enter}{Enter}');

    expect(client.resetPassword).toHaveBeenCalledOnce();
    expectFieldLocked(passwordField());
    expectFieldLocked(confirmationField());
    expect(confirmationField()).toHaveFocus();

    await act(async () => finish());
    expect(await inPage().findByText(/הסיסמה שונתה/)).toBeInTheDocument();
  });
});

describe('ResetPasswordPage - an account with two-factor on', () => {
  const codeField = () => screen.getByLabelText('קוד אימות');

  it('has no code field until the API says the account wants one - and the link is not spent', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValueOnce(new ApiError(400, 'TWO_FACTOR_CODE_REQUIRED', 'x'));
    expect(screen.queryByLabelText('קוד אימות')).not.toBeInTheDocument();

    await fill();
    await userEvent.click(submit());

    // Information (a shield, a status), not an error: the person did nothing wrong.
    expect(
      await within(screen.getByRole('main')).findByText(
        'בחשבון הזה מופעל אימות דו-שלבי. יש להזין את הקוד מהאפליקציה',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(codeField()).toHaveAttribute('autocomplete', 'one-time-code');
    expect(codeField()).toHaveFocus();
    // Still the form, with what was typed: the same link works once the code is there.
    expect(passwordField()).toHaveValue(PASSWORD);
    expect(screen.getByRole('button', { name: 'שמירת הסיסמה' })).toBeInTheDocument();
  });

  it('then sends the code, without the space in it, with the token and the password', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValueOnce(new ApiError(400, 'TWO_FACTOR_CODE_REQUIRED', 'x'));
    await fill();
    await userEvent.click(submit());
    await screen.findByLabelText('קוד אימות');

    await userEvent.type(codeField(), '123 456');
    await userEvent.click(submit());

    expect(client.resetPassword).toHaveBeenLastCalledWith(TOKEN, PASSWORD, '123456');
    expect(await inPage().findByText(/הסיסמה שונתה/)).toBeInTheDocument();
  });

  it('does not send without the code once it is asked for', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValueOnce(new ApiError(400, 'TWO_FACTOR_CODE_REQUIRED', 'x'));
    await fill();
    await userEvent.click(submit());
    await screen.findByLabelText('קוד אימות');

    await userEvent.click(submit());

    expect(client.resetPassword).toHaveBeenCalledTimes(1);
    expect(codeField()).toBeInvalid();
    expect(codeField()).toHaveAccessibleDescription(/נא להזין את הקוד מהאפליקציה/);
  });

  it('says a wrong code is wrong, on the code field, and keeps the form', async () => {
    const client = renderPage();
    client.resetPassword
      .mockRejectedValueOnce(new ApiError(400, 'TWO_FACTOR_CODE_REQUIRED', 'x'))
      .mockRejectedValueOnce(new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'x'));
    await fill();
    await userEvent.click(submit());
    await screen.findByLabelText('קוד אימות');

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());

    await waitFor(() => expect(codeField()).toBeInvalid());
    expect(codeField()).toHaveAccessibleDescription(/הקוד שגוי או שכבר שומש/);
    expect(codeField()).toHaveFocus();
    expect(screen.queryByText('בחירת סיסמה חדשה', { selector: 'p' })).not.toBeInTheDocument();
  });

  it('still shows the dead end when the link itself is the problem', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValueOnce(new ApiError(400, 'INVALID_RESET_TOKEN', 'x'));

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(screen.queryByLabelText('קוד אימות')).not.toBeInTheDocument();
  });
});

describe('ResetPasswordPage - the card of the new look (docs/design/auth.md, page 4 and rules 2, 4, 7 and 9)', () => {
  const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;
  const rule = () => document.querySelector('[data-met]') as HTMLElement;

  it('is a page of the new look: its scope, one h1 in the card with Or over it, and a tab title', () => {
    renderPage();

    const card = heading().parentElement as HTMLElement;
    expect(document.querySelector('[data-look="dna"]')).not.toBeNull();
    expect(card).toContainElement(peek());
    expect(document.title).toBe('בחירת סיסמה חדשה · מסחר אוטומטי');
  });

  it('ticks the length rule as it is met, with the same words, and tells a screen reader', async () => {
    renderPage();
    expect(rule()).toHaveAttribute('data-met', 'false');
    expect(rule()).toHaveTextContent('לפחות 10 תווים');

    await userEvent.type(passwordField(), 'short');
    expect(rule()).toHaveAttribute('data-met', 'false');
    await userEvent.type(passwordField(), ' and long enough');

    expect(rule()).toHaveAttribute('data-met', 'true');
    expect(rule()).toHaveTextContent('לפחות 10 תווים');
    expect(rule().querySelector('svg')).toHaveClass('text-brand');
    expect(rule()).toHaveTextContent('מתקיים');
  });

  it('describes the password field by the rule', () => {
    renderPage();

    expect(passwordField()).toHaveAccessibleDescription(/לפחות 10 תווים/);
    expect(rule().id).not.toBe('');
    expect(passwordField().getAttribute('aria-describedby')).toContain(rule().id);
  });

  it('shuts Or’s eyes at both passwords, and at the code', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValueOnce(new ApiError(400, 'TWO_FACTOR_CODE_REQUIRED', 'x'));

    await userEvent.click(passwordField());
    expect(peek()).toHaveAttribute('data-shut', 'true');
    await userEvent.click(confirmationField());
    expect(peek()).toHaveAttribute('data-shut', 'true');
    await fill();
    await userEvent.click(submit());
    await screen.findByLabelText('קוד אימות');
    expect(peek()).toHaveAttribute('data-shut', 'true');
  });

  it('shows the account’s request for its code as information with a shield, never as an error, and keeps Or calm', async () => {
    const client = renderPage();
    client.resetPassword.mockRejectedValueOnce(new ApiError(400, 'TWO_FACTOR_CODE_REQUIRED', 'x'));

    await fill();
    await userEvent.click(submit());

    const note = (await inPage().findByText(/בחשבון הזה מופעל אימות דו-שלבי/)).closest(
      'div[class*="rounded-alert"]',
    ) as HTMLElement;
    expect(note).toHaveAttribute('role', 'status');
    expect(note).toHaveClass('border-line-strong');
    expect(note.querySelector('svg path[d*="M12 3a12"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(peek()).toHaveAttribute('data-mood', 'calm');
  });

  it('has Or sad when a field is refused, and plays the sink again for the next try', async () => {
    renderPage();
    expect(peek()).toHaveAttribute('data-mood', 'calm');

    await userEvent.click(submit());
    expect(peek()).toHaveAttribute('data-mood', 'sad');
    const first = peek().querySelector('[data-reaction]');

    await userEvent.click(submit());
    await waitFor(() => expect(peek().querySelector('[data-reaction]')).not.toBe(first));
  });

  it('cheers when the password is changed: two hops with sparks, and one plain ending with one orange button', async () => {
    const client = renderPage();
    client.resetPassword.mockResolvedValue(undefined);

    await fill();
    await userEvent.click(submit());

    expect(await inPage().findByText(/הסיסמה שונתה/)).toBeInTheDocument();
    expect(peek()).toHaveAttribute('data-mood', 'cheer');
    expect(peek().querySelector('[data-reaction="cheer"]')).not.toBeNull();
    expect(peek().querySelectorAll('.or-sparks path')).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'להתחברות' })).toHaveClass('bg-cta', 'w-full');
    expect(screen.queryByLabelText('סיסמה חדשה')).not.toBeInTheDocument();
  });

  it('has Or sad for a dead link, with one alert and one orange button, nothing else', async () => {
    renderPage({ route: '/reset-password' });

    expect(await inPage().findByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'בקשת קישור חדש' })).toHaveClass('bg-cta', 'w-full');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });
});
