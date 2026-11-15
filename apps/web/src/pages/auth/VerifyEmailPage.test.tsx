import { act, screen, waitFor, within } from '@testing-library/react';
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

    expect((await screen.findByText('האימייל אומת בהצלחה')).closest('[role]')).toHaveAttribute(
      'role',
      'status',
    );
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

      expect((await screen.findByText('האימייל אומת בהצלחה')).closest('[role]')).toHaveAttribute(
        'role',
        'status',
      );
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

      expect((await screen.findByText('האימייל אומת בהצלחה')).closest('[role]')).toHaveAttribute(
        'role',
        'status',
      );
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

describe('VerifyEmailPage - the card of the new look (docs/design/auth.md, page 1 and rules 2, 5, 8 and 9)', () => {
  const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;

  it('is a page of the new look: its scope, one h1 in the card with Or over it, and a tab title', async () => {
    renderPage();

    const card = ((await heading()) as HTMLElement).parentElement as HTMLElement;
    expect(document.querySelector('[data-look="dna"]')).not.toBeNull();
    expect(card).toContainElement(peek());
    expect(document.title).toBe('אימות אימייל · מסחר אוטומטי');
  });

  it('shows the header of someone signed in but not verified: their name as text and the way out, and no links into the product', async () => {
    renderPage();
    await heading();

    const bar = screen.getByRole('banner');
    expect(bar).toHaveTextContent('דנה');
    expect(within(bar).getByRole('button', { name: 'התנתקות' })).toBeInTheDocument();
    expect(within(bar).queryByRole('link', { name: 'אסטרטגיות' })).not.toBeInTheDocument();
    expect(within(bar).queryByRole('link', { name: /החשבון של/ })).not.toBeInTheDocument();
  });

  it('makes the address stand out on the butter highlight, left to right, in the sentence that says where the link went', async () => {
    renderPage();
    await heading();

    const address = screen.getByText('dana@example.com');
    expect(address.tagName).toBe('BDI');
    expect(address).toHaveClass('bg-butter', 'font-semibold');
    expect(address.closest('p')).toHaveTextContent('שלחנו קישור אימות אל dana@example.com');
  });

  it('makes "שליחת קישור חדש" the outline button, not the orange: the main act happens in the inbox', async () => {
    renderPage();
    await heading();

    expect(resendButton()).toHaveClass('border-line-strong');
    expect(resendButton()).not.toHaveClass('bg-cta');
    expect(screen.queryByRole('button', { name: 'המשך' })).not.toBeInTheDocument();
  });

  it('has Or calm to begin with, and smiling (a hop) when a new link has been sent', async () => {
    renderPage();
    await heading();
    expect(peek()).toHaveAttribute('data-mood', 'calm');

    await userEvent.click(resendButton());
    await screen.findByText('קישור חדש נשלח. בדקו את תיבת הדואר');
    expect(peek()).toHaveAttribute('data-mood', 'happy');
    expect(peek().querySelector('[data-reaction="hop"]')).not.toBeNull();
  });

  it('has Or sad when the link could not be sent', async () => {
    const client = renderPage();
    client.resendVerification.mockRejectedValue(new NetworkError());
    await heading();

    await userEvent.click(resendButton());

    await screen.findByRole('alert');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('cheers when the address is verified: two hops with sparks, and the one orange button to go on', async () => {
    const client = renderPage({ route: `/verify-email?token=${TOKEN}` });
    client.verifyEmail.mockResolvedValue(sampleUser({ emailVerified: true }));

    await screen.findByText('האימייל אומת בהצלחה');

    expect(peek()).toHaveAttribute('data-mood', 'cheer');
    expect(peek().querySelector('[data-reaction="cheer"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'המשך' })).toHaveClass('bg-cta', 'w-full');
  });

  it('has Or sad for a link that does not work, and still offers a fresh one', async () => {
    const client = renderPage({ route: `/verify-email?token=${TOKEN}` });
    client.verifyEmail.mockRejectedValue(new ApiError(400, 'INVALID_VERIFICATION_TOKEN', 'x'));

    await screen.findByRole('alert');

    expect(peek()).toHaveAttribute('data-mood', 'sad');
    expect(resendButton()).toBeInTheDocument();
  });

  it('hops once when the fix opens, shuts its eyes for the password in it, and is sad for an error in it', async () => {
    renderPage();
    await heading();
    expect(peek().querySelector('[data-reaction]')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'הכתובת שגויה?' }));

    expect(peek().querySelector('[data-reaction="hop"]')).not.toBeNull();
    const form = screen.getByRole('form', { name: 'תיקון כתובת האימייל' });
    await userEvent.click(within(form).getByLabelText('סיסמה'));
    expect(peek()).toHaveAttribute('data-shut', 'true');
    await userEvent.click(within(form).getByRole('button', { name: 'עדכון הכתובת ושליחת קישור' }));
    await waitFor(() => expect(peek()).toHaveAttribute('data-mood', 'sad'));
  });

  it('opens the fix inside the same card, under a thin line, and gives the focus back to its button when it closes', async () => {
    renderPage();
    await heading();
    const card = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;

    await userEvent.click(screen.getByRole('button', { name: 'הכתובת שגויה?' }));
    const form = screen.getByRole('form', { name: 'תיקון כתובת האימייל' });
    expect(card).toContainElement(form);
    expect(form).toHaveClass('border-t', 'border-line');

    await userEvent.keyboard('{Escape}');

    expect(screen.getByRole('button', { name: 'הכתובת שגויה?' })).toHaveFocus();
    expect(screen.queryByRole('form', { name: 'תיקון כתובת האימייל' })).not.toBeInTheDocument();
  });

  it('makes "הכתובת שגויה?" a 44 px text action right under the resend button', async () => {
    renderPage();
    await heading();

    expect(screen.getByRole('button', { name: 'הכתובת שגויה?' })).toHaveClass('min-h-11');
  });

  it('forgets what the fix form said when it is closed: opened again it is calm, and does not play the sink again', async () => {
    renderPage();
    await heading();
    await userEvent.click(screen.getByRole('button', { name: 'הכתובת שגויה?' }));
    const form = () => screen.getByRole('form', { name: 'תיקון כתובת האימייל' });
    await userEvent.click(
      within(form()).getByRole('button', { name: 'עדכון הכתובת ושליחת קישור' }),
    );
    await waitFor(() => expect(peek()).toHaveAttribute('data-mood', 'sad'));
    await userEvent.click(within(form()).getByRole('button', { name: 'ביטול' }));
    expect(peek()).toHaveAttribute('data-mood', 'calm');
    const sunk = peek().querySelector('[data-reaction]');

    await userEvent.click(screen.getByRole('button', { name: 'הכתובת שגויה?' }));

    expect(peek()).toHaveAttribute('data-mood', 'calm');
    expect(peek().querySelector('[data-reaction]')).not.toBe(sunk);
    expect(peek().querySelector('[data-reaction="droop"]')).toBeNull();
  });
});
