import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { DeleteAccountPage } from './DeleteAccountPage.js';

const TOKEN = 'a'.repeat(43);

const LocationProbe = () => {
  const location = useLocation();
  // Not <output>: its implicit "status" role would collide with the page's own alerts.
  return <span data-testid="location">{location.pathname + location.search}</span>;
};

const renderPage = (
  route = `/account/delete?token=${TOKEN}`,
  configure: (client: ReturnType<typeof createFakeAuthClient>) => void = () => {},
) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  client.confirmAccountDeletion.mockResolvedValue(undefined);
  configure(client);
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/account/delete" element={<DeleteAccountPage />} />
        <Route path="/account-deleted" element={<h1>החשבון נמחק</h1>} />
      </Routes>
      <LocationProbe />
    </StrictMode>,
    { route, client },
  );
  return client;
};

const heading = () => screen.findByRole('heading', { level: 1, name: 'אישור מחיקת החשבון' });
const deleteButton = (name = 'מחיקת החשבון לצמיתות') => screen.findByRole('button', { name });
const box = () => screen.getByRole('checkbox', { name: /הבנתי שהמחיקה סופית/ });

describe('DeleteAccountPage', () => {
  it('deletes nothing until the box is ticked and the button pressed - even when the page renders twice', async () => {
    const client = renderPage();
    await heading();
    await deleteButton();

    expect(client.confirmAccountDeletion).not.toHaveBeenCalled();
    expect(screen.getByText(/לא סוגר פוזיציות פתוחות ולא מבטל מפתחות בבורסה/)).toBeInTheDocument();
    expect(screen.getByText(/יומן האבטחה וראיות ההסכמה נשמרים/)).toBeInTheDocument();
  });

  it('takes the token out of the address bar', async () => {
    renderPage();
    await heading();

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/account\/delete$/),
    );
  });

  it('asks for the box first - and says so on the box, with the focus there', async () => {
    const client = renderPage();
    await userEvent.click(await deleteButton());

    expect(client.confirmAccountDeletion).not.toHaveBeenCalled();
    expect(box()).toBeInvalid();
    expect(screen.getByText('יש לאשר שהמחיקה סופית כדי להמשיך')).toBeInTheDocument();
    expect(box()).toHaveFocus();
  });

  it('deletes the account with the token from the address, and moves on to the goodbye page', async () => {
    const client = renderPage();
    await heading();

    await userEvent.click(box());
    await userEvent.click(await deleteButton());

    expect(client.confirmAccountDeletion).toHaveBeenCalledExactlyOnceWith(TOKEN);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/account-deleted$/),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' }),
    ).toBeInTheDocument();
  });

  it('sends the request once however many times the button is pressed while it is out', async () => {
    const client = renderPage(`/account/delete?token=${TOKEN}`, (c) =>
      c.confirmAccountDeletion.mockReturnValue(new Promise(() => {})),
    );
    await heading();
    await userEvent.click(box());

    const button = await deleteButton();
    await userEvent.click(button);
    await userEvent.click(button);

    expectUnavailable(button);
    expect(client.confirmAccountDeletion).toHaveBeenCalledTimes(1);
  });

  it('says a link that is dead, and offers no second try with it', async () => {
    renderPage(`/account/delete?token=${TOKEN}`, (c) =>
      c.confirmAccountDeletion.mockRejectedValue(
        new ApiError(400, 'INVALID_DELETE_ACCOUNT_TOKEN', 'bad'),
      ),
    );
    await heading();
    await userEvent.click(box());
    await userEvent.click(await deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לחשבון שלי' })).toHaveAttribute(
      'href',
      '/account?tab=data',
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('offers another try when the answer says nothing about the link', async () => {
    const client = renderPage(`/account/delete?token=${TOKEN}`, (c) =>
      c.confirmAccountDeletion.mockRejectedValueOnce(new NetworkError()),
    );
    await heading();
    await userEvent.click(box());
    await userEvent.click(await deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    await userEvent.click(await deleteButton('נסו שוב'));

    expect(client.confirmAccountDeletion).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/account-deleted$/),
    );
  });

  it('says the account is closed and the deletion will be finished, and offers no second try', async () => {
    renderPage(`/account/delete?token=${TOKEN}`, (c) =>
      c.confirmAccountDeletion.mockRejectedValue(
        new ApiError(409, 'DELETION_IN_PROGRESS', 'cut off'),
      ),
    );
    await heading();
    await userEvent.click(box());
    await userEvent.click(await deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('המחיקה תושלם בקרוב');
    // The sessions are over: trying again cannot work.
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'מחיקת החשבון לצמיתות' })).not.toBeInTheDocument();
  });

  it('tells an account that became an admin that it cannot be deleted from here', async () => {
    renderPage(`/account/delete?token=${TOKEN}`, (c) =>
      c.confirmAccountDeletion.mockRejectedValue(
        new ApiError(403, 'ADMIN_ACCOUNT_NOT_DELETABLE', 'no'),
      ),
    );
    await heading();
    await userEvent.click(box());
    await userEvent.click(await deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('חשבון מנהל אי אפשר למחוק מכאן');
  });

  it('shows no server text for a refusal it does not know', async () => {
    renderPage(`/account/delete?token=${TOKEN}`, (c) =>
      c.confirmAccountDeletion.mockRejectedValue(new ApiError(500, 'BOOM', 'secret stack')),
    );
    await heading();
    await userEvent.click(box());
    await userEvent.click(await deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
    expect(screen.queryByText(/secret stack/)).not.toBeInTheDocument();
  });

  it('says so when the address has no token, and never asks the server', async () => {
    const client = renderPage('/account/delete');
    await heading();

    expect(await screen.findByRole('alert')).toHaveTextContent('הקישור חסר או שגוי');
    expect(screen.queryByRole('button', { name: 'מחיקת החשבון לצמיתות' })).not.toBeInTheDocument();
    expect(client.confirmAccountDeletion).not.toHaveBeenCalled();
  });
});

/** What a page may carry, as the design has it (docs/design/account.md, round 4): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('DeleteAccountPage - the new look (docs/design/account.md, round 4)', () => {
  it('has no character, the sentence about open positions in the serious zone, and the red button as the only filled one', async () => {
    renderPage();
    await heading();

    expect(orOf()).toBeNull();
    expect(screen.getByRole('note')).toHaveTextContent('לא סוגר פוזיציות פתוחות');
    const red = await deleteButton();
    expect(red.className).toContain('bg-danger');
    expect(red.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(filledOnes()).toEqual([red]);
  });

  it('goes back with a text link under the red button, to the tab of its data - there is nothing to undo before the press', async () => {
    renderPage();
    await heading();

    const cancel = screen.getByRole('link', { name: 'ביטול' });
    expect(cancel).toHaveAttribute('href', '/account?tab=data');
    expect(cancel.className).not.toContain('border-');
  });

  it('holds the box while it sends, with aria-disabled and not disabled', async () => {
    renderPage(undefined, (c) =>
      c.confirmAccountDeletion.mockReturnValue(new Promise<void>(() => {})),
    );
    await heading();
    await userEvent.click(box());
    await userEvent.click(await deleteButton());

    await waitFor(() => expect(box()).toHaveAttribute('aria-disabled', 'true'));
    expect(box()).not.toBeDisabled();
    // A request that is out cannot be taken back: nothing on the page says "cancel" then.
    expect(screen.queryByRole('link', { name: 'ביטול' })).not.toBeInTheDocument();
  });
});
