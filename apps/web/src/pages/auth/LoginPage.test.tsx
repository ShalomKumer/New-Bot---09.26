import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { AuthProvider } from '../../contexts/AuthContext.js';
import { ThemeProvider } from '../../contexts/ThemeContext.js';
import { expectFieldLocked, expectFieldOpen } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { LoginPage } from './LoginPage.js';

const VerifyProbe = () => {
  const location = useLocation();
  return <p>verify page {location.search}</p>;
};

const routes = (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/" element={<p>home page</p>} />
    <Route path="/verify-email" element={<VerifyProbe />} />
  </Routes>
);

/** The form is behind "המשך עם אימייל" until it is asked for; most tests want it open. */
const openEmailForm = () => fireEvent.click(screen.getByRole('button', { name: 'המשך עם אימייל' }));

const renderPage = ({ client = createFakeAuthClient(), route = '/login', open = true } = {}) => {
  renderApp(routes, { route, client });
  if (open) openEmailForm();
  return client;
};

/** Like renderPage, but arriving with the router state RequireAuth leaves behind. */
const renderPageWithReturnPath = (from: { pathname: string; search: string }) => {
  const client = createFakeAuthClient();
  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: { from } }]}>
      <ThemeProvider>
        <AuthProvider client={client}>{routes}</AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
  openEmailForm();
  return client;
};

const fields = () => ({
  email: screen.getByLabelText('אימייל'),
  password: screen.getByLabelText('סיסמה'),
  submit: screen.getByRole('button', { name: 'התחברות' }),
});

const fillValidForm = async () => {
  const f = fields();
  await userEvent.type(f.email, ' dana@example.com ');
  await userEvent.type(f.password, 'x');
  return f;
};

describe('LoginPage', () => {
  it('shows the form, the Google option and the way to registration', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'התחברות' })).toBeInTheDocument();
    expect(fields().password).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByRole('link', { name: 'המשך עם Google' })).toHaveAttribute(
      'href',
      'https://api.test/api/auth/google',
    );
    expect(screen.getByRole('link', { name: 'להרשמה' })).toHaveAttribute('href', '/register');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('points whoever cannot get in at the help page, which has the way to write to us', () => {
    renderPage({ open: false });
    expect(screen.getByRole('link', { name: 'מה אפשר לעשות' })).toHaveAttribute('href', '/help');
  });

  describe('the two ways in', () => {
    it('starts with two options and no form: Google, then "המשך עם אימייל"', () => {
      renderPage({ open: false });

      const google = screen.getByRole('link', { name: 'המשך עם Google' });
      const email = screen.getByRole('button', { name: 'המשך עם אימייל' });
      expect(email).toHaveAttribute('aria-expanded', 'false');
      expect(google.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(google).toHaveClass('bg-google');
      expect(email).toHaveClass('border', 'bg-transparent');
      expect(email).not.toHaveClass('bg-accent');
      for (const label of ['אימייל', 'סיסמה']) {
        expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
      }
      expect(screen.queryByRole('link', { name: 'שכחתי סיסמה' })).not.toBeInTheDocument();
    });

    it('opens the form in its place when the email option is pressed, with the focus on its first field', async () => {
      renderPage({ open: false });

      await userEvent.click(screen.getByRole('button', { name: 'המשך עם אימייל' }));

      expect(screen.queryByRole('button', { name: 'המשך עם אימייל' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('אימייל')).toHaveFocus();
      // Google stays one press away.
      expect(screen.getByRole('link', { name: 'המשך עם Google' })).toBeInTheDocument();
    });

    it('opens with the keyboard', async () => {
      renderPage({ open: false });

      // Tab reaches it after the skip link, the bar and the Google link; the press is what matters.
      act(() => screen.getByRole('button', { name: 'המשך עם אימייל' }).focus());
      await userEvent.keyboard('{Enter}');

      expect(screen.getByLabelText('אימייל')).toHaveFocus();
    });
  });

  it('puts the Google option first, and the password form after it', () => {
    renderPage();

    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    const form = fields().email.closest('form')!;
    expect(google.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('makes Google the first choice, in its own light theme, with the password form as the second choice', () => {
    renderPage();

    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(google).toHaveClass('bg-google', 'text-on-google');
    expect(google).toHaveClass('border', 'border-google-line');
    const submit = fields().submit;
    expect(submit).toHaveClass('border', 'bg-transparent');
    expect(submit).not.toHaveClass('bg-accent');
  });

  it('keeps a failure from Google above the Google option', () => {
    renderPage({ route: '/login?error=google_failed' });

    const alert = screen.getByRole('alert');
    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(alert.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('links to the password reset from the password field', () => {
    renderPage();

    const link = screen.getByRole('link', { name: 'שכחתי סיסמה' });
    expect(link).toHaveAttribute('href', '/forgot-password');
    expect(
      fields().password.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('refuses an empty submit without calling the API', async () => {
    const client = renderPage();

    await userEvent.click(fields().submit);

    expect(fields().email).toHaveAccessibleDescription('נא להזין כתובת אימייל');
    expect(fields().password).toHaveAccessibleDescription('נא להזין סיסמה');
    expect(client.login).not.toHaveBeenCalled();
  });

  it('does not judge the password policy of an existing account', async () => {
    const client = renderPage();
    client.login.mockResolvedValue(sampleUser({ emailVerified: true }));
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    await waitFor(() => expect(screen.getByText('home page')).toBeInTheDocument());
    expect(client.login).toHaveBeenCalledWith({ email: 'dana@example.com', password: 'x' });
  });

  it('sends an unverified account to the verification page', async () => {
    const client = renderPage();
    client.login.mockResolvedValue(sampleUser({ emailVerified: false }));
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    await waitFor(() => expect(screen.getByText('verify page')).toBeInTheDocument());
  });

  it('returns to the page that asked for a sign-in, query string included', async () => {
    const client = renderPageWithReturnPath({ pathname: '/verify-email', search: '?token=abc' });
    client.login.mockResolvedValue(sampleUser({ emailVerified: false }));
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    await waitFor(() => expect(screen.getByText('verify page ?token=abc')).toBeInTheDocument());
  });

  it('gives one message for a wrong password or unknown email', async () => {
    const client = renderPage();
    client.login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'x'));
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('האימייל או הסיסמה שגויים');
    expect(f.submit).not.toHaveAttribute('aria-busy');
    expectFieldOpen(f.password);
  });

  it('explains a locked or suspended account', async () => {
    const client = renderPage();
    client.login.mockRejectedValueOnce(new ApiError(429, 'ACCOUNT_LOCKED', 'x'));
    const f = await fillValidForm();

    await userEvent.click(f.submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('יותר מדי ניסיונות כושלים');

    client.login.mockRejectedValueOnce(new ApiError(403, 'ACCOUNT_SUSPENDED', 'x'));
    await userEvent.click(f.submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('החשבון מושעה');
  });

  it('puts a server-side validation failure on the field it names', async () => {
    const client = renderPage();
    client.login.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'email', message: 'Invalid email' },
      ]),
    );
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    await waitFor(() => expect(f.email).toHaveAccessibleDescription('כתובת האימייל אינה תקינה'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains an unreachable server', async () => {
    const client = renderPage();
    client.login.mockRejectedValue(new NetworkError());
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
  });

  it('locks the form while the request is in flight', async () => {
    const client = renderPage();
    client.login.mockReturnValue(new Promise(() => undefined));
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    expect(f.submit).toHaveAttribute('aria-busy', 'true');
    expectFieldLocked(f.email);
  });

  it('does not send the request again when Enter is pressed in a field while it is in flight', async () => {
    const client = renderPage();
    client.login.mockReturnValue(new Promise(() => undefined));
    const f = await fillValidForm();

    await userEvent.click(f.submit);
    await userEvent.type(f.password, '{Enter}{Enter}');

    expect(client.login).toHaveBeenCalledTimes(1);
  });

  it('leaves the keyboard focus in the field after a refused attempt made with Enter', async () => {
    const client = renderPage();
    client.login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'x'));
    const f = await fillValidForm();

    await userEvent.type(f.password, '{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('האימייל או הסיסמה שגויים');
    expect(f.password).toHaveFocus();
  });

  it('moves focus to the first field that needs fixing', async () => {
    renderPage();

    await userEvent.click(fields().submit);
    expect(fields().email).toHaveFocus();

    await userEvent.type(fields().email, 'dana@example.com');
    await userEvent.click(fields().submit);
    expect(fields().password).toHaveFocus();
  });

  it('moves focus to the field the server rejects', async () => {
    const client = renderPage();
    client.login.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'email', message: 'Invalid email' },
      ]),
    );
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    await waitFor(() => expect(f.email).toHaveFocus());
  });

  it('does not leave an earlier failure on screen when the next attempt is refused on the page', async () => {
    const client = renderPage();
    client.login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'x'));
    const f = await fillValidForm();
    await userEvent.click(f.submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('האימייל או הסיסמה שגויים');

    await userEvent.clear(f.password);
    await userEvent.click(f.submit);

    expect(f.password).toHaveAccessibleDescription('נא להזין סיסמה');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('coming back from Google', () => {
    it('explains a known failure code', () => {
      renderPage({ route: '/login?error=link_required' });

      expect(screen.getByRole('alert')).toHaveTextContent('כבר קיים חשבון עם האימייל הזה');
    });

    it('tells whoever tries Google with an address just taken off an account what to do', () => {
      renderPage({ route: '/login?error=address_held' });

      expect(screen.getByRole('alert')).toHaveTextContent('הוסרה לאחרונה מחשבון קיים');
      expect(screen.getByRole('alert')).toHaveTextContent('זו לא הייתי אני');
    });

    it('explains a cancelled sign-in', () => {
      renderPage({ route: '/login?error=cancelled' });

      expect(screen.getByRole('alert')).toHaveTextContent('ההתחברות עם Google בוטלה');
    });

    it('never echoes an unknown code', () => {
      renderPage({ route: '/login?error=%3Cscript%3Ealert(1)%3C%2Fscript%3E' });

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('ההתחברות עם Google נכשלה');
      expect(alert).not.toHaveTextContent('script');
    });

    it('clears the Google message once the form is submitted', async () => {
      const client = renderPage({ route: '/login?error=cancelled' });
      client.login.mockReturnValue(new Promise(() => undefined));
      const f = await fillValidForm();

      await userEvent.click(f.submit);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});

describe('LoginPage - an account with two-factor on', () => {
  const StateProbe = () => {
    const location = useLocation();
    const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname;
    return <p>code page, from={from ?? 'nowhere'}</p>;
  };

  const renderWithCodePage = (state?: unknown) => {
    const client = createFakeAuthClient();
    client.login.mockResolvedValue({ twoFactorRequired: true });
    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/login', ...(state !== undefined ? { state } : {}) }]}
      >
        <ThemeProvider>
          <AuthProvider client={client}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/login/2fa" element={<StateProbe />} />
              <Route path="/" element={<p>home page</p>} />
            </Routes>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );
    openEmailForm();
    return client;
  };

  it('sends a right password on to the code page, and signs nobody in', async () => {
    renderWithCodePage();

    await fillValidForm();
    await userEvent.click(fields().submit);

    expect(await screen.findByText('code page, from=nowhere')).toBeInTheDocument();
    expect(screen.queryByText('home page')).not.toBeInTheDocument();
  });

  it('takes the page the person was going to along to the code page', async () => {
    renderWithCodePage({ from: { pathname: '/strategies', search: '' } });

    await fillValidForm();
    await userEvent.click(fields().submit);

    expect(await screen.findByText('code page, from=/strategies')).toBeInTheDocument();
  });
});
