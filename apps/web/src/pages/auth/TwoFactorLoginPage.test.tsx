import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { AuthProvider } from '../../contexts/AuthContext.js';
import { ThemeProvider } from '../../contexts/ThemeContext.js';
import { expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { BarProviders } from '../../test/BarProviders.js';
import { renderApp } from '../../test/render.js';
import { TwoFactorLoginPage } from './TwoFactorLoginPage.js';

const routes = (
  <Routes>
    <Route path="/login/2fa" element={<TwoFactorLoginPage />} />
    <Route path="/login" element={<p>login page</p>} />
    <Route path="/" element={<p>home page</p>} />
    <Route path="/verify-email" element={<p>verify page</p>} />
    <Route path="/strategies" element={<p>strategies page</p>} />
  </Routes>
);

const renderPage = (client = createFakeAuthClient()) => {
  renderApp(routes, { route: '/login/2fa', client });
  return client;
};

const codeField = () => screen.getByLabelText('קוד אימות');
const submit = () => screen.getByRole('button', { name: 'אימות' });

describe('TwoFactorLoginPage', () => {
  it('asks for the six digits in one field the browser and the phone know how to fill', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'אימות דו-שלבי' })).toBeInTheDocument();
    expect(codeField()).toHaveAttribute('autocomplete', 'one-time-code');
    expect(codeField()).toHaveAttribute('inputmode', 'numeric');
    expect(codeField()).toHaveAttribute('dir', 'ltr');
    expect(codeField()).toHaveAttribute('type', 'text');
    expect(codeField()).toHaveFocus();
    expect(screen.getByRole('link', { name: 'חזרה להתחברות' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends the code without the space an app puts in the middle, then goes home', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockResolvedValue(sampleUser({ emailVerified: true }));

    await userEvent.type(codeField(), ' 123 456 ');
    await userEvent.click(submit());

    expect(client.verifyTwoFactor).toHaveBeenCalledExactlyOnceWith('123456');
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('signs in with a backup code after the switch, in a plain text field', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockResolvedValue(sampleUser({ emailVerified: true }));
    await userEvent.type(codeField(), '123');

    await userEvent.click(screen.getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));

    const field = screen.getByLabelText('קוד גיבוי');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('autocomplete', 'off');
    expect(field).toHaveAttribute('inputmode', 'text');
    await userEvent.type(field, 'ABCDE fghjk');
    await userEvent.click(submit());

    expect(client.verifyTwoFactor).toHaveBeenCalledExactlyOnceWith('ABCDEfghjk');
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('checks a backup code before sending it, and goes back to the app code', async () => {
    const client = renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));
    await userEvent.type(screen.getByLabelText('קוד גיבוי'), '123456');

    await userEvent.click(submit());

    expect(client.verifyTwoFactor).not.toHaveBeenCalled();
    expect(screen.getByLabelText('קוד גיבוי')).toHaveAccessibleDescription(/10 תווים/);
    await userEvent.click(screen.getByRole('button', { name: 'חזרה לקוד מהאפליקציה' }));
    expect(codeField()).toHaveValue('');
    expect(codeField()).toHaveAttribute('autocomplete', 'one-time-code');
  });

  it('sends an unverified user on to verification', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockResolvedValue(sampleUser({ emailVerified: false }));

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('returns to the page the person was going to before signing in', async () => {
    const client = createFakeAuthClient();
    client.verifyTwoFactor.mockResolvedValue(sampleUser({ emailVerified: true }));
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/login/2fa',
            state: { from: { pathname: '/strategies', search: '?x=1' } },
          },
        ]}
      >
        <ThemeProvider>
          <AuthProvider client={client}>
            <BarProviders>{routes}</BarProviders>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());

    expect(await screen.findByText('strategies page')).toBeInTheDocument();
  });

  it.each([
    ['nothing', '', 'נא להזין את הקוד מהאפליקציה'],
    ['five digits', '12345', 'הקוד הוא בן 6 ספרות'],
    ['seven digits', '1234567', 'הקוד הוא בן 6 ספרות'],
    ['letters', 'abcdef', 'הקוד הוא בן 6 ספרות'],
  ])(
    'does not send %s: it says what is wrong and puts the focus on the field',
    async (_label, typed, message) => {
      const client = renderPage();
      if (typed !== '') await userEvent.type(codeField(), typed);

      await userEvent.click(submit());

      expect(client.verifyTwoFactor).not.toHaveBeenCalled();
      expect(codeField()).toHaveAccessibleDescription(message);
      expect(codeField()).toBeInvalid();
      expect(codeField()).toHaveFocus();
    },
  );

  it('says a wrong or used code is wrong, keeps the field, and lets the person try again', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockRejectedValueOnce(new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'x'));
    client.verifyTwoFactor.mockResolvedValueOnce(sampleUser({ emailVerified: true }));

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());

    expect(await screen.findByText(/הקוד שגוי או שכבר שומש/)).toBeInTheDocument();
    expect(codeField()).toBeInvalid();
    expect(codeField()).toHaveFocus();
    expect(codeField()).toHaveValue('123456');

    await userEvent.clear(codeField());
    await userEvent.type(codeField(), '654321');
    await userEvent.click(submit());
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('sends the person back to the password when the sign-in has run out', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockRejectedValue(new ApiError(400, 'SIGN_IN_EXPIRED', 'x'));

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('ההתחברות פגה. יש להתחבר מחדש.');
    expect(screen.getByRole('link', { name: 'חזרה להתחברות' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('קוד אימות')).not.toBeInTheDocument();
  });

  it.each([
    [new ApiError(429, 'ACCOUNT_LOCKED', 'x'), /יותר מדי ניסיונות/],
    [new NetworkError(), /אין חיבור לשרת/],
  ])('shows other failures as a message on top, not on the field', async (failure, message) => {
    const client = renderPage();
    client.verifyTwoFactor.mockRejectedValue(failure);

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(codeField()).not.toBeInvalid();
  });

  it('holds the field while it is sending, and sends once', async () => {
    const client = renderPage();
    let finish: (() => void) | undefined;
    client.verifyTwoFactor.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(sampleUser({ emailVerified: true }));
      }),
    );

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());
    await userEvent.click(submit());

    expectFieldLocked(codeField());
    expectUnavailable(submit());
    expect(client.verifyTwoFactor).toHaveBeenCalledTimes(1);

    finish?.();
    await waitFor(() => expect(screen.getByText('home page')).toBeInTheDocument());
  });
});

describe('TwoFactorLoginPage - the card of the new look (docs/design/auth.md, page 2 and rules 2 and 9)', () => {
  const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;

  it('is a page of the new look: its scope, one h1 in the card with Or over it, and a tab title', () => {
    renderPage();

    const card = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
    expect(document.querySelector('[data-look="dna"]')).not.toBeNull();
    expect(card).toContainElement(peek());
    expect(document.title).toBe('אימות דו-שלבי · מסחר אוטומטי');
  });

  it('has Or shut its eyes at the code from the moment the page arrives with the field in focus, and never read it', async () => {
    renderPage();

    await waitFor(() => expect(peek()).toHaveAttribute('data-shut', 'true'));
    expect(peek().querySelector('.or-pupils')).toBeNull();

    await userEvent.type(codeField(), '123456');
    expect(peek()).toHaveAttribute('data-shut', 'true');
  });

  it('keeps Or’s eyes shut for the backup code too, and calm to begin with', async () => {
    renderPage();
    expect(peek()).toHaveAttribute('data-mood', 'calm');

    await userEvent.click(screen.getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));

    expect(peek()).toHaveAttribute('data-shut', 'true');
  });

  it('draws the digits large and spaced, and a backup code large and not spaced', async () => {
    renderPage();
    expect(codeField()).toHaveClass('text-lead', 'tabular-nums', 'tracking-[0.3em]');

    await userEvent.click(screen.getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));

    expect(screen.getByLabelText('קוד גיבוי')).not.toHaveClass('tracking-[0.3em]');
  });

  it('has Or sad for a refused code, and plays the sink again for the next one', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockRejectedValue(new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'x'));

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());
    await screen.findByText(/הקוד שגוי או שכבר שומש/);
    expect(peek()).toHaveAttribute('data-mood', 'sad');
    const first = peek().querySelector('[data-reaction]');

    await userEvent.click(submit());
    await waitFor(() => expect(client.verifyTwoFactor).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(peek().querySelector('[data-reaction]')).not.toBe(first));
  });

  it('has Or sad for a lock, and for a code that fails its own check before it is sent', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockRejectedValue(new ApiError(429, 'ACCOUNT_LOCKED', 'x'));

    await userEvent.click(submit());
    expect(peek()).toHaveAttribute('data-mood', 'sad');

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());
    await screen.findByRole('alert');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('shows an expired sign-in as one alert and one orange button back to sign-in, nothing else, with Or sad', async () => {
    const client = renderPage();
    client.verifyTwoFactor.mockRejectedValue(new ApiError(400, 'SIGN_IN_EXPIRED', 'x'));

    await userEvent.type(codeField(), '123456');
    await userEvent.click(submit());

    const back = await screen.findByRole('link', { name: 'חזרה להתחברות' });
    expect(back).toHaveClass('bg-cta', 'w-full');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'אימות' })).not.toBeInTheDocument();
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('makes the way back a 44 px link, and the submit the one orange button', () => {
    renderPage();

    expect(screen.getByRole('link', { name: 'חזרה להתחברות' })).toHaveClass(
      'after:-inset-y-3.5',
      'underline',
    );
    expect(submit()).toHaveClass('bg-cta');
  });
});
