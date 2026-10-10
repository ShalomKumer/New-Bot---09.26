import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { expectFieldLocked } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { VerifyEmailPage } from './VerifyEmailPage.js';

const TYPO = 'dana@gmial.com';
const RIGHT = 'dana@gmail.com';
const PASSWORD = 'correct horse battery staple';

const renderPage = ({ route = '/verify-email' } = {}) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ email: TYPO }));
  client.correctEmail.mockImplementation((email) => Promise.resolve(sampleUser({ email })));
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Routes>
    </StrictMode>,
    { route, client },
  );
  return client;
};

const trigger = () => screen.findByRole('button', { name: 'הכתובת שגויה?' });
const form = () => screen.getByRole('form', { name: 'תיקון כתובת האימייל' });
const addressField = () => within(form()).getByLabelText('הכתובת הנכונה');
const passwordField = () => within(form()).getByLabelText('סיסמה');
const submit = () => within(form()).getByRole('button', { name: 'עדכון הכתובת ושליחת קישור' });

/** A typed password is an input's value, not text content: look at the values. */
const noFieldHolds = (value: string) =>
  expect(Array.from(document.querySelectorAll('input'), (input) => input.value)).not.toContain(
    value,
  );

const open = async () => {
  await userEvent.click(await trigger());
};
const fill = async (email = RIGHT, password = PASSWORD) => {
  await userEvent.type(addressField(), email);
  await userEvent.type(passwordField(), password);
};

describe('"wrong address?" on the verification page', () => {
  it('is offered next to the new-link button, and opens a form with the focus on the address', async () => {
    renderPage();

    await open();

    expect(form()).toBeInTheDocument();
    expect(addressField()).toHaveFocus();
    expect(addressField()).toHaveAttribute('autocomplete', 'off');
    expect(addressField()).toHaveAttribute('dir', 'ltr');
    expect(passwordField()).toHaveAttribute('autocomplete', 'current-password');
    // The new-link button would send to the wrong address: it is not offered while fixing.
    expect(screen.queryByRole('button', { name: /שליחת קישור חדש/ })).not.toBeInTheDocument();
    // A password manager is told which account the password is for.
    const username = form().querySelector('input[name="username"]');
    expect(username).toHaveValue(TYPO);
    expect(username).toHaveAttribute('aria-hidden', 'true');
    expect(username).toHaveAttribute('tabindex', '-1');
  });

  it('sends the trimmed address and the password, then shows the new address and starts the cooldown', async () => {
    const client = renderPage();
    await open();

    await userEvent.type(addressField(), `  ${RIGHT} `);
    await userEvent.type(passwordField(), PASSWORD);
    await userEvent.click(submit());

    expect(client.correctEmail).toHaveBeenCalledExactlyOnceWith(RIGHT, PASSWORD);
    expect(await screen.findByText(`הכתובת עודכנה. שלחנו קישור אימות אל ${RIGHT}`)).toBeVisible();
    expect(screen.queryByRole('form', { name: 'תיקון כתובת האימייל' })).not.toBeInTheDocument();
    // The page now says where the link went: the new address, not the wrong one.
    expect(screen.getByText(RIGHT, { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText(TYPO)).not.toBeInTheDocument();
    // The server just mailed a link: asking for another waits like after any send.
    expect(screen.getByRole('button', { name: /אפשר לבקש שוב בעוד/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    // The password left the page, and the focus went back to the button that opened the form.
    noFieldHolds(PASSWORD);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'הכתובת שגויה?' })).toHaveFocus(),
    );
    expect(client.resendVerification).not.toHaveBeenCalled();
  });

  it('asks for both fields, and for an address that differs from the wrong one, before sending anything', async () => {
    const client = renderPage();
    await open();

    await userEvent.click(submit());
    expect(addressField()).toBeInvalid();
    expect(passwordField()).toBeInvalid();
    expect(addressField()).toHaveFocus();

    await userEvent.type(addressField(), TYPO);
    await userEvent.type(passwordField(), PASSWORD);
    await userEvent.click(submit());
    expect(screen.getByText('זו כבר כתובת האימייל של החשבון')).toBeInTheDocument();

    await userEvent.clear(addressField());
    await userEvent.type(addressField(), 'not-an-email');
    await userEvent.click(submit());
    expect(addressField()).toBeInvalid();

    expect(client.correctEmail).not.toHaveBeenCalled();
  });

  it('says the password is wrong on the password field, keeps what was typed, and puts the focus there', async () => {
    const client = renderPage();
    client.correctEmail.mockRejectedValue(new ApiError(400, 'INCORRECT_PASSWORD', 'wrong'));
    await open();
    await fill();

    await userEvent.click(submit());

    expect(await screen.findByText('הסיסמה הנוכחית שגויה')).toBeInTheDocument();
    await waitFor(() => expect(passwordField()).toHaveFocus());
    expect(addressField()).toHaveValue(RIGHT);
    expect(passwordField()).toHaveValue(PASSWORD);
  });

  it('says plainly when the address belongs to another account', async () => {
    const client = renderPage();
    client.correctEmail.mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'taken'));
    await open();
    await fill();

    await userEvent.click(submit());

    expect(await screen.findByText('כבר קיים חשבון עם האימייל הזה')).toBeInTheDocument();
    await waitFor(() => expect(addressField()).toHaveFocus());
    expect(addressField()).toBeInvalid();
  });

  it('points at the address when the server refuses its shape', async () => {
    const client = renderPage();
    client.correctEmail.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid', [{ path: 'email', message: 'x' }]),
    );
    await open();
    await fill();

    await userEvent.click(submit());

    expect(
      await screen.findByText('כתובת האימייל אינה תקינה, או שהיא זהה לכתובת הנוכחית'),
    ).toBeInTheDocument();
  });

  it.each([
    ['a locked account', new ApiError(429, 'ACCOUNT_LOCKED', 'locked'), /יותר מדי ניסיונות/],
    ['a rate limit', new ApiError(429, 'TOO_MANY_REQUESTS', 'slow down'), /יותר מדי בקשות/],
    ['an account that changed', new ApiError(409, 'ACCOUNT_CHANGED', 'changed'), /החשבון השתנה/],
    [
      'an account that is verified now',
      new ApiError(409, 'EMAIL_ALREADY_VERIFIED', 'x'),
      /כבר אומת/,
    ],
    ['no connection', new NetworkError(), /אין חיבור לשרת/],
  ])('shows %s on top of the form and keeps what was typed', async (_name, error, message) => {
    const client = renderPage();
    client.correctEmail.mockRejectedValue(error);
    await open();
    await fill();

    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(addressField()).toHaveValue(RIGHT);
    expect(passwordField()).toHaveValue(PASSWORD);
  });

  it('holds the fields and ignores a second press while the request is out', async () => {
    const client = renderPage();
    let finish: (user: ReturnType<typeof sampleUser>) => void = () => undefined;
    client.correctEmail.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await open();
    await fill();

    await userEvent.click(submit());
    await userEvent.click(submit());

    expect(client.correctEmail).toHaveBeenCalledOnce();
    expectFieldLocked(addressField());
    expectFieldLocked(passwordField());
    finish(sampleUser({ email: RIGHT }));
    expect(await screen.findByText(/הכתובת עודכנה/)).toBeInTheDocument();
  });

  it('closes on "ביטול" and on Escape without sending, hands the focus back, and forgets the password', async () => {
    const client = renderPage();
    await open();
    await fill();

    await userEvent.click(within(form()).getByRole('button', { name: 'ביטול' }));
    expect(screen.queryByRole('form', { name: 'תיקון כתובת האימייל' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'הכתובת שגויה?' })).toHaveFocus(),
    );

    await open();
    expect(addressField()).toHaveValue('');
    expect(passwordField()).toHaveValue('');
    await userEvent.type(passwordField(), PASSWORD);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('form', { name: 'תיקון כתובת האימייל' })).not.toBeInTheDocument();
    noFieldHolds(PASSWORD);
    expect(client.correctEmail).not.toHaveBeenCalled();
    // Back to the original choice: ask for another link to the same address.
    expect(screen.getByRole('button', { name: /שליחת קישור חדש/ })).toBeInTheDocument();
  });

  it('clears what the link for the wrong address said, once the address is fixed', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ email: TYPO }));
    client.verifyEmail.mockRejectedValue(new ApiError(400, 'INVALID_VERIFICATION_TOKEN', 'x'));
    client.correctEmail.mockImplementation((email) => Promise.resolve(sampleUser({ email })));
    renderApp(
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Routes>,
      { route: `/verify-email?token=${'a'.repeat(43)}`, client },
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await open();
    await fill();
    await userEvent.click(submit());

    expect(await screen.findByText(/הכתובת עודכנה/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('drops the session when the API says it is gone', async () => {
    const client = renderPage();
    client.correctEmail.mockRejectedValue(unauthorized());
    await open();
    await fill();

    await userEvent.click(submit());

    await waitFor(() => expect(screen.queryByRole('heading')).not.toBeInTheDocument());
  });
});
