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

  it('signs out a browser that was signed in: the API ended that session too', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderPage({ client });
    await screen.findByRole('button', { name: 'התנתקות' });

    await fill();
    await userEvent.click(submit());

    await inPage().findByText(/הסיסמה שונתה/);
    expect(client.logout).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument(),
    );
  });

  it('still says the password changed when signing out fails', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    client.logout.mockRejectedValue(new NetworkError());
    renderPage({ client });
    await screen.findByRole('button', { name: 'התנתקות' });

    await fill();
    await userEvent.click(submit());

    expect(await inPage().findByText(/הסיסמה שונתה/)).toBeInTheDocument();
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

    expect(passwordField()).toHaveAccessibleDescription('נא לבחור סיסמה');
    expect(confirmationField()).toHaveAccessibleDescription('נא להזין את הסיסמה שוב');
    expect(passwordField()).toHaveFocus();
    expect(client.resetPassword).not.toHaveBeenCalled();
  });

  it('applies the password policy and the confirmation before asking the API', async () => {
    const client = renderPage();

    await fill('short', 'short');
    await userEvent.click(submit());
    expect(passwordField()).toHaveAccessibleDescription('הסיסמה חייבת להכיל לפחות 10 תווים');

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

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'בחשבון הזה מופעל אימות דו-שלבי. יש להזין את הקוד מהאפליקציה',
    );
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
