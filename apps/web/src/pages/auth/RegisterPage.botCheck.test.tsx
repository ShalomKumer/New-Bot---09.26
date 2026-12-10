import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/authClient.js';
import { createFakeAuthClient } from '../../test/fakeAuthClient.js';
import { createFakeBotCheckClient } from '../../test/fakeBotCheckClient.js';
import {
  installFakeTurnstile,
  removeFakeTurnstile,
  type FakeTurnstile,
} from '../../test/fakeTurnstile.js';
import { renderApp } from '../../test/render.js';
import { RegisterPage } from './RegisterPage.js';

const SITE_KEY = '0x4AAAAAAAexamplesitekey1';

/** The registration page of a site whose bot check is ON. */
const renderPage = (client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/register', client, botCheckClient: createFakeBotCheckClient(SITE_KEY) },
  );
  fireEvent.click(screen.getByRole('button', { name: 'המשך עם אימייל' }));
  return client;
};

const fillAndSend = async () => {
  await userEvent.type(screen.getByLabelText('שם'), 'דנה לוי');
  await userEvent.type(screen.getByLabelText('אימייל'), 'dana@example.com');
  await userEvent.type(screen.getByLabelText('סיסמה'), 'correct horse battery');
  await userEvent.type(screen.getByLabelText('אימות סיסמה'), 'correct horse battery');
  await userEvent.click(screen.getByRole('checkbox'));
  await userEvent.click(screen.getByRole('button', { name: 'הרשמה' }));
};

describe('RegisterPage - the check that keeps bots out (docs/bot-check.md)', () => {
  let widget: FakeTurnstile;

  beforeEach(() => {
    widget = installFakeTurnstile();
  });
  afterEach(() => {
    removeFakeTurnstile();
    vi.useRealTimers();
  });

  it('asks for a proof made for the registration, and tells the visitor who checks and what goes to them', async () => {
    renderPage();

    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    expect(widget.options().action).toBe('register');
    expect(await screen.findByText(/הטופס הזה מוגן מרובוטים/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'הפרטים במדיניות הפרטיות' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
  });

  it('sends the form with the proof, and only once the proof has come', async () => {
    const client = renderPage();
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

    await fillAndSend();
    expect(client.register).not.toHaveBeenCalled();

    act(() => widget.solve('proof-1'));

    await waitFor(() => expect(client.register).toHaveBeenCalledOnce());
    expect(client.register).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'dana@example.com' }),
      'proof-1',
    );
  });

  it('keeps the form and says, in words, that the check did not pass when the API refuses the proof', async () => {
    const client = createFakeAuthClient();
    client.register.mockRejectedValue(new ApiError(403, 'BOT_CHECK_FAILED', 'refused'));
    renderPage(client);
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.solve('proof-1'));

    await fillAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent('בדיקת האבטחה לא עברה. נסו שוב');
    expect(screen.getByLabelText('אימייל')).toHaveValue('dana@example.com');
    // The proof that was refused is spent: a new one is asked for.
    expect(widget.api.reset).toHaveBeenCalled();
  });

  it('says the check is unavailable, never that the visitor failed, when the server could not ask Cloudflare', async () => {
    const client = createFakeAuthClient();
    client.register.mockRejectedValue(new ApiError(503, 'BOT_CHECK_UNAVAILABLE', 'down'));
    renderPage(client);
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.solve('proof-1'));

    await fillAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'בדיקת האבטחה לא זמינה כרגע. נסו שוב בעוד כמה דקות',
    );
  });

  it('sends nothing, and says why, when the check could not run in this browser', async () => {
    const client = renderPage();
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.fail());

    await fillAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent('לא הצלחנו להפעיל את בדיקת האבטחה');
    expect(client.register).not.toHaveBeenCalled();
  });

  it('asks for a new proof for "send a new link" in the notice that replaces the form', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createFakeAuthClient();
    client.register.mockResolvedValue({ claimSent: true });
    renderPage(client);
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.solve('proof-1'));
    await fillAndSend();
    await screen.findByText(/כבר רשומה בחשבון שלא אומת/);
    expect(client.register).toHaveBeenLastCalledWith(expect.anything(), 'proof-1');

    // The form is gone and the proof was spent: the page holds a place for the check, and a new proof is made.
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledTimes(2));
    expect(widget.api.remove).toHaveBeenCalledWith('widget-1');
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    act(() => widget.solve('proof-2'));
    await userEvent.click(await screen.findByRole('button', { name: 'שליחת קישור חדש' }));

    await waitFor(() => expect(client.register).toHaveBeenCalledTimes(2));
    expect(client.register).toHaveBeenLastCalledWith(expect.anything(), 'proof-2');
  });
});
