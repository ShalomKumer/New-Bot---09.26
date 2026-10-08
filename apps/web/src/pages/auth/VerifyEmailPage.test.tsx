import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import type { User } from '../../api/authClient.js';
import { expectAvailable, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { RESEND_COOLDOWN_SECONDS, VerifyEmailPage } from './VerifyEmailPage.js';

const TOKEN = 'a'.repeat(43);

const LocationProbe = () => {
  const location = useLocation();
  // Not <output>: its implicit "status" role would collide with the page's own alerts.
  return <span data-testid="location">{location.pathname + location.search}</span>;
};

interface Options {
  readonly client?: ReturnType<typeof createFakeAuthClient>;
  readonly route?: string;
  readonly user?: User | null;
}

const renderPage = ({
  client = createFakeAuthClient(),
  route = '/verify-email',
  user = sampleUser(),
}: Options = {}) => {
  if (user !== null) client.me.mockResolvedValue(user);
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Routes>
      <LocationProbe />
    </StrictMode>,
    { route, client },
  );
  return client;
};

const heading = () => screen.findByRole('heading', { level: 1, name: 'אימות אימייל' });
const resendButton = () => screen.getByRole('button', { name: /שליחת קישור חדש|אפשר לבקש שוב/ });

describe('VerifyEmailPage', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders nothing for a visitor who is not signed in', async () => {
    const client = renderPage({ user: null });

    await waitFor(() => expect(client.me).toHaveBeenCalled());
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('tells the signed-in user where the link went and offers a new one', async () => {
    const client = renderPage();

    expect(await heading()).toBeInTheDocument();
    expect(screen.getByText('dana@example.com')).toHaveAttribute('dir', 'ltr');
    expectAvailable(resendButton());
    expect(client.verifyEmail).not.toHaveBeenCalled();
    expect(client.resendVerification).not.toHaveBeenCalled();
  });

  it('shows the done state for an account that is already verified', async () => {
    const client = renderPage({ user: sampleUser({ emailVerified: true }) });

    expect(await screen.findByText('האימייל אומת בהצלחה')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('link', { name: 'המשך' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: /קישור/ })).not.toBeInTheDocument();
    expect(client.verifyEmail).not.toHaveBeenCalled();
  });

  describe('resend', () => {
    it('sends a new link, then holds the button for the cooldown', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const client = renderPage();
      await heading();

      await userEvent.click(resendButton());

      expect(client.resendVerification).toHaveBeenCalledOnce();
      expect(await screen.findByRole('status')).toHaveTextContent('קישור חדש נשלח');
      expectUnavailable(resendButton());
      expect(resendButton()).toHaveTextContent(`בעוד ${RESEND_COOLDOWN_SECONDS} שניות`);

      await act(() => vi.advanceTimersByTimeAsync((RESEND_COOLDOWN_SECONDS - 1) * 1000));
      expect(resendButton()).toHaveTextContent('בעוד 1 שניות');
      expectUnavailable(resendButton());

      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(resendButton()).toHaveTextContent('שליחת קישור חדש');
      expectAvailable(resendButton());
    });

    it('starts the cooldown when the API says a link was just sent', async () => {
      const client = renderPage();
      client.resendVerification.mockRejectedValue(
        new ApiError(429, 'VERIFICATION_COOLDOWN', 'wait'),
      );
      await heading();

      await userEvent.click(resendButton());

      expect(await screen.findByRole('alert')).toHaveTextContent('פחות מדקה');
      expectUnavailable(resendButton());
    });

    it('leaves the button usable after any other failure', async () => {
      const client = renderPage();
      client.resendVerification.mockRejectedValue(new NetworkError());
      await heading();

      await userEvent.click(resendButton());

      expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
      expectAvailable(resendButton());
    });
  });

  describe('opening the emailed link', () => {
    it('redeems the token exactly once, scrubs the URL and shows the done state', async () => {
      const client = renderPage({ route: `/verify-email?token=${TOKEN}` });
      client.verifyEmail.mockResolvedValue(sampleUser({ emailVerified: true }));

      expect(await screen.findByText('האימייל אומת בהצלחה')).toHaveAttribute('role', 'status');
      expect(screen.getByRole('link', { name: 'המשך' })).toHaveAttribute('href', '/');
      expect(client.verifyEmail).toHaveBeenCalledTimes(1);
      expect(client.verifyEmail).toHaveBeenCalledWith(TOKEN);
      expect(screen.getByTestId('location')).toHaveTextContent('/verify-email');
      await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('token'));
    });

    it('explains a bad link and still offers a fresh one', async () => {
      const client = renderPage({ route: `/verify-email?token=${TOKEN}` });
      client.verifyEmail.mockRejectedValue(
        new ApiError(400, 'INVALID_VERIFICATION_TOKEN', 'Invalid'),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent('הקישור אינו תקין או שפג תוקפו');
      expectAvailable(resendButton());
      await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('token'));
    });

    it('does not spend the token on an account that is already verified', async () => {
      const client = renderPage({
        route: `/verify-email?token=${TOKEN}`,
        user: sampleUser({ emailVerified: true }),
      });

      expect(await screen.findByText('האימייל אומת בהצלחה')).toHaveAttribute('role', 'status');
      await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('token'));
      expect(client.verifyEmail).not.toHaveBeenCalled();
    });

    it('renders nothing once the API says the session is gone', async () => {
      const client = renderPage({ route: `/verify-email?token=${TOKEN}` });
      client.verifyEmail.mockRejectedValue(unauthorized());

      await waitFor(() => expect(client.verifyEmail).toHaveBeenCalledOnce());
      await waitFor(() => expect(screen.queryByRole('heading')).not.toBeInTheDocument());
    });
  });
});
