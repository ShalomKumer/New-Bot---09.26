import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { expectAvailable, expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { ForgotPasswordPage, RESET_REQUEST_COOLDOWN_SECONDS } from './ForgotPasswordPage.js';

const announcement = () => document.querySelector('.sr-only[aria-live]');
// The note and the announcer say the same sentence: look inside the page's own content.
const inPage = () => within(screen.getByRole('main'));

const renderPage = (client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/login" element={<p>login page</p>} />
    </Routes>,
    { route: '/forgot-password', client },
  );
  return client;
};

const emailField = () => screen.getByLabelText('אימייל');
const submit = () => screen.getByRole('button', { name: 'שליחת קישור' });
const resendButton = () => screen.getByRole('button', { name: /שליחת קישור חדש|אפשר לבקש שוב/ });

const sendFor = async (address = 'dana@example.com') => {
  await userEvent.type(emailField(), address);
  await userEvent.click(submit());
};

describe('ForgotPasswordPage', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks for the address and offers the way back to sign-in', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'איפוס סיסמה' })).toBeInTheDocument();
    expect(emailField()).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByRole('link', { name: 'חזרה להתחברות' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('refuses an empty submit without calling the API, and puts focus on the field', async () => {
    const client = renderPage();

    await userEvent.click(submit());

    expect(emailField()).toHaveAccessibleDescription('נא להזין כתובת אימייל');
    expect(emailField()).toHaveFocus();
    expect(client.requestPasswordReset).not.toHaveBeenCalled();
  });

  it('refuses something that is not an address', async () => {
    const client = renderPage();

    await sendFor('not-an-email');

    expect(emailField()).toHaveAccessibleDescription('כתובת האימייל אינה תקינה');
    expect(client.requestPasswordReset).not.toHaveBeenCalled();
  });

  it('asks for the link with the trimmed address and says only that one was sent if there is an account', async () => {
    const client = renderPage();

    await sendFor('  dana@example.com ');

    expect(client.requestPasswordReset).toHaveBeenCalledExactlyOnceWith('dana@example.com');
    expect(await inPage().findByText(/אם יש חשבון עם הכתובת/)).toHaveTextContent(
      'אם יש חשבון עם הכתובת dana@example.com, שלחנו אליה קישור לאיפוס הסיסמה.',
    );
    expect(screen.getByText('dana@example.com')).toHaveAttribute('dir', 'ltr');
    // The form is gone; the page's heading takes the focus it left behind.
    expect(screen.queryByLabelText('אימייל')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'איפוס סיסמה' })).toHaveFocus();
    await waitFor(() => expect(announcement()).toHaveTextContent('אם יש חשבון עם הכתובת'));
    expect(screen.getByRole('link', { name: 'חזרה להתחברות' })).toBeInTheDocument();
  });

  it('holds the resend button for the same minute the API holds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = renderPage();
    await sendFor();

    await inPage().findByText(/אם יש חשבון עם הכתובת/);
    expectUnavailable(resendButton());
    expect(resendButton()).toHaveTextContent(`בעוד ${RESET_REQUEST_COOLDOWN_SECONDS} שניות`);

    // Pressing it now changes nothing.
    await userEvent.click(resendButton());
    expect(client.requestPasswordReset).toHaveBeenCalledOnce();

    await act(() => vi.advanceTimersByTimeAsync(RESET_REQUEST_COOLDOWN_SECONDS * 1000));
    expect(resendButton()).toHaveTextContent('שליחת קישור חדש');
    expectAvailable(resendButton());

    await userEvent.click(resendButton());
    expect(client.requestPasswordReset).toHaveBeenCalledTimes(2);
    expect(client.requestPasswordReset).toHaveBeenLastCalledWith('dana@example.com');
    expectUnavailable(resendButton());
  });

  it('keeps the form, and what was typed, when the request fails', async () => {
    const client = renderPage();
    client.requestPasswordReset.mockRejectedValue(
      new ApiError(429, 'TOO_MANY_REQUESTS', 'slow down'),
    );

    await sendFor();

    expect(await screen.findByRole('alert')).toHaveTextContent('יותר מדי בקשות');
    expect(emailField()).toHaveValue('dana@example.com');
    expect(screen.queryByText(/אם יש חשבון עם הכתובת/)).not.toBeInTheDocument();
    expectAvailable(submit());
  });

  it('says when the server cannot be reached', async () => {
    const client = renderPage();
    client.requestPasswordReset.mockRejectedValue(new NetworkError());

    await sendFor();

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
  });

  it('shows the field message when the API rejects the address the page accepted', async () => {
    const client = renderPage();
    client.requestPasswordReset.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'email', message: 'Invalid email' },
      ]),
    );

    await sendFor();

    await waitFor(() =>
      expect(emailField()).toHaveAccessibleDescription('כתובת האימייל אינה תקינה'),
    );
    expect(emailField()).toHaveFocus();
  });

  it('sends once when Enter is pressed twice, and holds the field meanwhile', async () => {
    const client = renderPage();
    let finish: () => void = () => undefined;
    client.requestPasswordReset.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    await userEvent.type(emailField(), 'dana@example.com');

    await userEvent.keyboard('{Enter}{Enter}');

    expect(client.requestPasswordReset).toHaveBeenCalledOnce();
    expectFieldLocked(emailField());
    expect(emailField()).toHaveFocus();

    await act(async () => finish());
    expect(await inPage().findByText(/אם יש חשבון עם הכתובת/)).toBeInTheDocument();
  });
});

describe('ForgotPasswordPage - the card of the new look (docs/design/auth.md, page 3 and rules 5, 6 and 9)', () => {
  const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;

  it('is a page of the new look: its scope, one h1 in the card with Or over it, and a tab title', () => {
    renderPage();

    const card = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
    expect(document.querySelector('[data-look="dna"]')).not.toBeNull();
    expect(card).toContainElement(peek());
    expect(document.title).toBe('איפוס סיסמה · מסחר אוטומטי');
  });

  it('answers with a letter, not a tick: the site cannot say that there is an account, so it does not look like a success', async () => {
    renderPage();

    await sendFor();

    const note = (await inPage().findByText(/אם יש חשבון עם הכתובת/)).closest(
      'div[class*="rounded-alert"]',
    ) as HTMLElement;
    expect(note).toHaveClass('border-line-strong');
    expect(note).not.toHaveClass('border-brand');
    expect(note.querySelector('svg')).toHaveClass('text-muted');
    expect(note.querySelector('svg path[d*="M3 7"]')).not.toBeNull();
  });

  it('keeps Or calm for that answer, because the site cannot confirm what it says', async () => {
    renderPage();
    expect(peek()).toHaveAttribute('data-mood', 'calm');

    await sendFor();
    await inPage().findByText(/אם יש חשבון עם הכתובת/);

    expect(peek()).toHaveAttribute('data-mood', 'calm');
    expect(peek().querySelector('[data-reaction]')).toBeNull();
  });

  it('makes the address stand out on the butter highlight, left to right', async () => {
    renderPage();

    await sendFor('dana@example.com');

    const address = await inPage().findByText('dana@example.com');
    expect(address.tagName).toBe('BDI');
    expect(address).toHaveClass('bg-butter', 'font-semibold');
    expect(address).toHaveAttribute('dir', 'ltr');
  });

  it('offers "the address is wrong?" after the answer, and puts the address back in the field to be fixed (approved for stage 4)', async () => {
    renderPage();
    await sendFor('dana@exmaple.com');
    await inPage().findByText(/אם יש חשבון עם הכתובת/);

    await userEvent.click(screen.getByRole('button', { name: 'הכתובת שגויה? חזרה לטופס' }));

    expect(emailField()).toHaveValue('dana@exmaple.com');
    expect(emailField()).toHaveFocus();
    expect(inPage().queryByText(/אם יש חשבון עם הכתובת/)).not.toBeInTheDocument();
    expect(submit()).toBeInTheDocument();
  });

  it('asks again with the fixed address, and the resend of the answer is the outline button, not the orange', async () => {
    const client = renderPage();
    await sendFor('dana@exmaple.com');
    await inPage().findByText(/אם יש חשבון עם הכתובת/);
    expect(resendButton()).toHaveClass('border-line-strong');
    expect(resendButton()).not.toHaveClass('bg-cta');

    await userEvent.click(screen.getByRole('button', { name: 'הכתובת שגויה? חזרה לטופס' }));
    await userEvent.clear(emailField());
    await userEvent.type(emailField(), 'dana@example.com');
    await userEvent.click(submit());

    await inPage().findByText('dana@example.com');
    expect(client.requestPasswordReset).toHaveBeenLastCalledWith('dana@example.com');
  });

  it('has Or sad when the address is refused or the server cannot be reached, and the submit is the one orange button', async () => {
    const client = renderPage();
    client.requestPasswordReset.mockRejectedValue(new NetworkError());
    expect(submit()).toHaveClass('bg-cta');

    await userEvent.click(submit());
    expect(peek()).toHaveAttribute('data-mood', 'sad');

    await userEvent.type(emailField(), 'dana@example.com');
    await userEvent.click(submit());
    await screen.findByRole('alert');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('has Or look at the address field, and the way back a 44 px link', () => {
    renderPage();

    expect(peek()).toHaveAttribute('data-shut', 'false');
    expect(screen.getByRole('link', { name: 'חזרה להתחברות' })).toHaveClass(
      'after:-inset-y-3.5',
      'underline',
    );
  });
});
