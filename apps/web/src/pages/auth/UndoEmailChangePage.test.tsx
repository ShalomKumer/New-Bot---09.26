import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { UndoEmailChangePage } from './UndoEmailChangePage.js';

const TOKEN = 'b'.repeat(43);
const PASSWORD = 'a brand new passphrase 42';

const inPage = () => within(screen.getByRole('main'));

const LocationProbe = () => {
  const location = useLocation();
  return <span data-testid="location">{location.pathname + location.search + location.hash}</span>;
};

const renderPage = ({
  client = createFakeAuthClient(),
  route = `/undo-email-change#token=${TOKEN}`,
} = {}) => {
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/undo-email-change" element={<UndoEmailChangePage />} />
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
      <LocationProbe />
    </StrictMode>,
    { route, client },
  );
  return client;
};

const passwordField = () => screen.getByLabelText('סיסמה חדשה');
const confirmationField = () => screen.getByLabelText('אימות סיסמה');
const submit = () => screen.getByRole('button', { name: 'החזרת הכתובת ושמירת הסיסמה' });
const heading = () => screen.getByRole('heading', { level: 1, name: 'החזרת הכתובת הקודמת' });

const fill = async (password = PASSWORD) => {
  await userEvent.type(passwordField(), password);
  await userEvent.type(confirmationField(), password);
};

describe('UndoEmailChangePage', () => {
  it('says what it does, asks for the new password twice, and keeps the token out of sight', async () => {
    renderPage();

    expect(heading()).toBeInTheDocument();
    expect(inPage().getByText(/מחזירים את הכתובת הקודמת ובוחרים סיסמה חדשה/)).toBeInTheDocument();
    expect(passwordField()).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmationField()).toHaveAttribute('autocomplete', 'new-password');
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/undo-email-change$/),
    );
    expect(document.body.textContent).not.toContain(TOKEN);
  });

  it('puts the address back with the link’s token and the chosen password, then offers sign-in', async () => {
    const client = renderPage();

    await fill();
    await userEvent.click(submit());

    expect(client.undoEmailChange).toHaveBeenCalledExactlyOnceWith(TOKEN, PASSWORD);
    expect(client.resetPassword).not.toHaveBeenCalled();
    expect(await inPage().findByText(/הכתובת הקודמת הוחזרה/)).toHaveTextContent(
      'הכתובת הקודמת הוחזרה והסיסמה שונתה. כל ההתחברויות לחשבון נותקו.',
    );
    expect(screen.getByRole('link', { name: 'להתחברות' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('סיסמה חדשה')).not.toBeInTheDocument();
    await waitFor(() => expect(heading()).toHaveFocus());
    // Nobody was signed in here, so there is nothing to sign out.
    expect(client.logout).not.toHaveBeenCalled();
  });

  it('stops showing a browser that was signed in as signed in: the API ended that session too', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderPage({ client });
    await screen.findByRole('button', { name: 'התנתקות' });

    await fill();
    await userEvent.click(submit());

    await inPage().findByText(/הכתובת הקודמת הוחזרה/);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument(),
    );
    expect(client.logout).not.toHaveBeenCalled();
  });

  it('shows the dead end, not a form, when the page is opened without a token', () => {
    const client = renderPage({ route: '/undo-email-change' });

    expect(screen.getByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(screen.getByRole('alert')).toHaveTextContent('פנו אלינו');
    expect(screen.getByRole('link', { name: 'להתחברות' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('סיסמה חדשה')).not.toBeInTheDocument();
    expect(client.undoEmailChange).not.toHaveBeenCalled();
  });

  it('ignores a token in the query string: the link never puts it there', () => {
    const client = renderPage({ route: `/undo-email-change?token=${TOKEN}` });

    expect(screen.getByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(client.undoEmailChange).not.toHaveBeenCalled();
  });

  it('gives way to the dead end when the link is spent, expired or wrong', async () => {
    const client = renderPage();
    client.undoEmailChange.mockRejectedValue(
      new ApiError(400, 'INVALID_EMAIL_CHANGE_UNDO_TOKEN', 'invalid link'),
    );

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('אם עדיין אין לכם גישה לחשבון');
    expect(screen.queryByLabelText('סיסמה חדשה')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(PASSWORD);
  });

  it('says plainly that the old address belongs to another account now, and keeps the form', async () => {
    const client = renderPage();
    client.undoEmailChange.mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'taken'));

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'הכתובת הקודמת כבר שייכת לחשבון אחר',
    );
    expect(passwordField()).toHaveValue(PASSWORD);
  });

  it('keeps what was typed when the server cannot be reached', async () => {
    const client = renderPage();
    client.undoEmailChange.mockRejectedValue(new NetworkError());

    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(passwordField()).toHaveValue(PASSWORD);
    expect(confirmationField()).toHaveValue(PASSWORD);
  });

  it('asks for the code when the account has two-factor on, and sends it with the same link', async () => {
    const client = renderPage();
    client.undoEmailChange.mockRejectedValueOnce(
      new ApiError(400, 'TWO_FACTOR_CODE_REQUIRED', 'x'),
    );

    await fill();
    await userEvent.click(submit());
    const code = await screen.findByLabelText('קוד אימות');
    await userEvent.type(code, '123456');
    await userEvent.click(submit());

    expect(client.undoEmailChange).toHaveBeenLastCalledWith(TOKEN, PASSWORD, '123456');
    expect(await inPage().findByText(/הכתובת הקודמת הוחזרה/)).toBeInTheDocument();
  });
});

describe('UndoEmailChangePage - the card of the new look (docs/design/auth.md, page 6 and rules 2, 4 and 9)', () => {
  const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;

  it('is a page of the new look, and Or is here too, by the user’s decision of 2026-10-18', () => {
    renderPage();

    const card = heading().parentElement as HTMLElement;
    expect(document.querySelector('[data-look="dna"]')).not.toBeNull();
    expect(card).toContainElement(peek());
    expect(document.title).toBe('החזרת הכתובת הקודמת · מסחר אוטומטי');
  });

  it('puts the consequence in a note of its own with an icon, and not inside the paragraph', () => {
    renderPage();

    const paragraph = inPage().getByText(/אם מישהו החליף את כתובת האימייל/);
    expect(paragraph).not.toHaveTextContent('ינותקו');
    const note = inPage()
      .getByText('כל ההתחברויות לחשבון ינותקו.')
      .closest('div[class*="rounded-alert"]') as HTMLElement;
    expect(note.querySelector('svg')).not.toBeNull();
    expect(note).not.toBe(paragraph);
  });

  it('cheers when the address is put back, and has one plain ending with one orange button', async () => {
    const client = renderPage();
    client.undoEmailChange.mockResolvedValue(undefined);

    await fill();
    await userEvent.click(submit());

    expect(await inPage().findByText(/הכתובת הקודמת הוחזרה/)).toBeInTheDocument();
    expect(peek()).toHaveAttribute('data-mood', 'cheer');
    expect(screen.getByRole('link', { name: 'להתחברות' })).toHaveClass('bg-cta');
  });

  it('has Or sad when the old address now belongs to another account', async () => {
    const client = renderPage();
    client.undoEmailChange.mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'x'));

    await fill();
    await userEvent.click(submit());

    expect(await inPage().findByRole('alert')).toHaveTextContent('כבר שייכת לחשבון אחר');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });
});
