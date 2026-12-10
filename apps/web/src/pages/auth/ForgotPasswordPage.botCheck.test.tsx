import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../../api/authClient.js';
import { createFakeAuthClient } from '../../test/fakeAuthClient.js';
import { createFakeBotCheckClient } from '../../test/fakeBotCheckClient.js';
import {
  installFakeTurnstile,
  removeFakeTurnstile,
  type FakeTurnstile,
} from '../../test/fakeTurnstile.js';
import { renderApp } from '../../test/render.js';
import { ForgotPasswordPage } from './ForgotPasswordPage.js';

const SITE_KEY = '0x4AAAAAAAexamplesitekey1';

/** The reset-request page of a site whose bot check is ON. */
const renderPage = (client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    </Routes>,
    {
      route: '/forgot-password',
      client,
      botCheckClient: createFakeBotCheckClient(SITE_KEY),
    },
  );
  return client;
};

const sendFor = async (address = 'dana@example.com') => {
  await userEvent.type(screen.getByLabelText('אימייל'), address);
  await userEvent.click(screen.getByRole('button', { name: 'שליחת קישור' }));
};

describe('ForgotPasswordPage - the check that keeps bots out (docs/bot-check.md)', () => {
  let widget: FakeTurnstile;

  beforeEach(() => {
    widget = installFakeTurnstile();
  });
  afterEach(() => {
    removeFakeTurnstile();
  });

  it('asks for a proof made for the reset request, with the notice of who checks', async () => {
    renderPage();

    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    expect(widget.options().action).toBe('password-reset');
    expect(await screen.findByText(/הטופס הזה מוגן מרובוטים/)).toBeInTheDocument();
  });

  it('does not ask for a proof of an address that is not one: a typo costs no proof', async () => {
    const client = renderPage();
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

    await sendFor('not-an-email');

    expect(await screen.findByText('כתובת האימייל אינה תקינה')).toBeInTheDocument();
    expect(client.requestPasswordReset).not.toHaveBeenCalled();
    expect(widget.api.reset).not.toHaveBeenCalled();
  });

  it('sends the request with the proof', async () => {
    const client = renderPage();
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.solve('proof-1'));

    await sendFor();

    await waitFor(() =>
      expect(client.requestPasswordReset).toHaveBeenCalledExactlyOnceWith(
        'dana@example.com',
        'proof-1',
      ),
    );
  });

  it('says in words that the check did not pass, and keeps the address', async () => {
    const client = createFakeAuthClient();
    client.requestPasswordReset.mockRejectedValue(new ApiError(403, 'BOT_CHECK_FAILED', 'refused'));
    renderPage(client);
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.solve('proof-1'));

    await sendFor();

    expect(await screen.findByRole('alert')).toHaveTextContent('בדיקת האבטחה לא עברה. נסו שוב');
    expect(screen.getByLabelText('אימייל')).toHaveValue('dana@example.com');
  });
});
