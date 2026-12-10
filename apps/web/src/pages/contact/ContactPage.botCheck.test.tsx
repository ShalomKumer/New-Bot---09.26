import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../../test/fakeAuthClient.js';
import { createFakeBotCheckClient } from '../../test/fakeBotCheckClient.js';
import { createFakeContactClient } from '../../test/fakeContactClient.js';
import {
  installFakeTurnstile,
  removeFakeTurnstile,
  type FakeTurnstile,
} from '../../test/fakeTurnstile.js';
import { renderApp } from '../../test/render.js';
import { ContactPage } from './ContactPage.js';

const SITE_KEY = '0x4AAAAAAAexamplesitekey1';
const MESSAGE = 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות';

/** The contact page of a site whose bot check is ON, for a visitor or for a signed-in account. */
const renderPage = ({ signedIn = false, contactClient = createFakeContactClient() } = {}) => {
  const client = createFakeAuthClient();
  if (signedIn) client.me.mockResolvedValue(sampleUser());
  else client.me.mockRejectedValue(unauthorized());
  renderApp(
    <Routes>
      <Route path="/contact" element={<ContactPage />} />
    </Routes>,
    {
      route: '/contact',
      client,
      contactClient,
      botCheckClient: createFakeBotCheckClient(SITE_KEY),
    },
  );
  return contactClient;
};

const fillAndSend = async () => {
  await userEvent.type(await screen.findByLabelText('האימייל שלכם'), 'dana@example.com');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'נושא' }), 'account');
  await userEvent.type(screen.getByLabelText('ההודעה'), MESSAGE);
  await userEvent.click(screen.getByRole('button', { name: 'שליחה' }));
};

describe('ContactPage - the check that keeps bots out (docs/bot-check.md)', () => {
  let widget: FakeTurnstile;

  beforeEach(() => {
    widget = installFakeTurnstile();
  });
  afterEach(() => {
    removeFakeTurnstile();
  });

  it('asks a visitor for a proof made for the contact form, with the notice of who checks', async () => {
    renderPage();

    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    expect(widget.options().action).toBe('contact');
    expect(await screen.findByText(/הטופס הזה מוגן מרובוטים/)).toBeInTheDocument();
  });

  it('sends the visitor’s message with the proof', async () => {
    const contactClient = renderPage();
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.solve('proof-1'));

    await fillAndSend();

    await waitFor(() => expect(contactClient.sendAsVisitor).toHaveBeenCalledOnce());
    expect(contactClient.sendAsVisitor).toHaveBeenCalledWith(
      { email: 'dana@example.com', topic: 'account', message: MESSAGE },
      'proof-1',
    );
  });

  it('never shows the check, loads nothing and sends no proof to a person who is signed in', async () => {
    const contactClient = renderPage({ signedIn: true });

    await screen.findByLabelText('ההודעה');
    expect(widget.api.render).not.toHaveBeenCalled();
    expect(screen.queryByText(/הטופס הזה מוגן מרובוטים/)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'נושא' }), 'account');
    await userEvent.type(screen.getByLabelText('ההודעה'), MESSAGE);
    await userEvent.click(screen.getByRole('button', { name: 'שליחה' }));

    await waitFor(() => expect(contactClient.sendAsAccount).toHaveBeenCalledOnce());
    expect(contactClient.sendAsVisitor).not.toHaveBeenCalled();
  });

  it('points a visitor whose check failed to the way around it: write from the account', async () => {
    const contactClient = createFakeContactClient({
      sendAsVisitor: () => Promise.reject(new ApiError(503, 'BOT_CHECK_UNAVAILABLE', 'down')),
    });
    renderPage({ contactClient });
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
    act(() => widget.solve('proof-1'));

    await fillAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'בדיקת האבטחה לא זמינה כרגע. נסו שוב בעוד כמה דקות. אם יש לכם חשבון, אפשר להתחבר ולכתוב משם.',
    );
    expect(screen.getByLabelText('ההודעה')).toHaveValue(MESSAGE);
  });
});
