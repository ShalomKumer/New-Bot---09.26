import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { AuthProvider } from '../../contexts/AuthContext.js';
import { ThemeProvider } from '../../contexts/ThemeContext.js';
import { expectFieldLocked, expectFieldOpen } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { BarProviders } from '../../test/BarProviders.js';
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

const renderPage = ({ client = createFakeAuthClient(), route = '/login' } = {}) => {
  renderApp(routes, { route, client });
  return client;
};

/** Like renderPage, but arriving with the router state RequireAuth leaves behind. */
const renderPageWithReturnPath = (from: { pathname: string; search: string }) => {
  const client = createFakeAuthClient();
  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: { from } }]}>
      <ThemeProvider>
        <AuthProvider client={client}>
          <BarProviders>{routes}</BarProviders>
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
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
    renderPage();
    expect(screen.getByRole('link', { name: 'מה אפשר לעשות' })).toHaveAttribute('href', '/help');
  });

  // The user's decision of 2026-10-18 (docs/design/auth.md): on sign-in the form is open from the start. Registration keeps its
  // "המשך עם אימייל".
  describe('the form is open from the start', () => {
    it('shows Google, then the address and the password, with no button to open them', () => {
      renderPage();

      const google = screen.getByRole('link', { name: 'המשך עם Google' });
      expect(screen.queryByRole('button', { name: 'המשך עם אימייל' })).not.toBeInTheDocument();
      expect(fields().email).toBeInTheDocument();
      expect(fields().password).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'שכחתי סיסמה' })).toBeInTheDocument();
      expect(
        google.compareDocumentPosition(fields().email) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('is reached from the first field by the keyboard: Tab goes to the address after the Google link', async () => {
      renderPage();

      screen.getByRole('link', { name: 'המשך עם Google' }).focus();
      await userEvent.tab();

      expect(fields().email).toHaveFocus();
    });
  });

  it('puts the Google option first, and the password form after it', () => {
    renderPage();

    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    const form = fields().email.closest('form')!;
    expect(google.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('makes Google the first choice, in Google’s own colours, and the submit the one orange button', () => {
    renderPage();

    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(google).toHaveClass('bg-gsi-fill', 'text-gsi-text');
    expect(google).toHaveClass('border', 'border-gsi-line');
    // The submit is the one orange button of the page (rule 9 of docs/design.md); Google's is never orange.
    expect(fields().submit).toHaveClass('bg-cta');
    expect(google).not.toHaveClass('bg-cta');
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
            <BarProviders>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/login/2fa" element={<StateProbe />} />
                <Route path="/" element={<p>home page</p>} />
              </Routes>
            </BarProviders>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );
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

  describe('the sign-in card of the new look (docs/design/auth.md, rules 1 to 3 and 9)', () => {
    const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;

    it('is a page of the new look: its scope, one h1 in the card, Or over the card and the mark in the bar', () => {
      renderPage();

      expect(document.querySelector('[data-look="dna"]')).not.toBeNull();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      const card = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
      expect(card).toContainElement(peek());
      expect(card).toContainElement(fields().submit);
      expect(document.querySelector('header [data-or="mark"]')).not.toBeNull();
      expect(document.title).toBe('התחברות · מסחר אוטומטי');
    });

    it('has Or calm to begin with, and sad when a field is refused, for as long as the message is there', async () => {
      renderPage();
      expect(peek()).toHaveAttribute('data-mood', 'calm');

      await userEvent.click(fields().submit);
      expect(peek()).toHaveAttribute('data-mood', 'sad');

      await userEvent.type(fields().email, 'd');
      expect(screen.queryByText('נא להזין כתובת אימייל')).not.toBeInTheDocument();
    });

    it('has Or sad when the server says no, and plays the sink again for the next try', async () => {
      const client = renderPage();
      client.login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'x'));
      const f = await fillValidForm();

      await userEvent.click(f.submit);
      await screen.findByRole('alert');
      expect(peek()).toHaveAttribute('data-mood', 'sad');
      const first = peek().querySelector('[data-reaction]');

      await userEvent.click(f.submit);
      await waitFor(() => expect(client.login).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(peek().querySelector('[data-reaction]')).not.toBe(first));
    });

    it('has Or sad for a failure that came back from Google, before anything is typed', () => {
      renderPage({ route: '/login?error=google_failed' });

      expect(peek()).toHaveAttribute('data-mood', 'sad');
    });

    it('has Or shut its eyes at the password, and look at the address', async () => {
      renderPage();

      await userEvent.click(fields().password);
      expect(peek()).toHaveAttribute('data-shut', 'true');
      await userEvent.click(fields().email);
      expect(peek()).toHaveAttribute('data-shut', 'false');
    });

    it('makes every link in the card a 44 px target, drawn as a link', () => {
      renderPage();

      for (const name of ['שכחתי סיסמה', 'להרשמה', 'מה אפשר לעשות']) {
        expect(screen.getByRole('link', { name })).toHaveClass('after:-inset-y-3.5', 'underline');
      }
    });
  });
});
