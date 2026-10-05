import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleExchangeAccount } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { ExchangeAccountsPage } from './ExchangeAccountsPage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/exchange-accounts" element={<ExchangeAccountsPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/exchange-accounts', botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitFor(() => expect(screen.queryAllByRole('status', { name: 'טוען' })).toHaveLength(0));

describe('ExchangeAccountsPage', () => {
  it('shows a spinner, then the empty state when there are no accounts', async () => {
    const client = renderPage();

    expect(screen.getAllByRole('status', { name: 'טוען' }).length).toBeGreaterThan(0);
    await waitForLoaded();

    expect(screen.getByText('עדיין לא חיברת חשבון בורסה.')).toBeInTheDocument();
    expect(client.listExchangeAccounts).toHaveBeenCalledTimes(1);
  });

  it('lists existing accounts, flagging an unusable one', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'חשבון ראשי' }),
      sampleExchangeAccount({ id: 'acct-2', label: 'חשבון שני', isUsable: false }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('חשבון ראשי')).toBeInTheDocument();
    expect(screen.getByText('חשבון שני')).toBeInTheDocument();
    expect(screen.getByText('לא תקין')).toBeInTheDocument();
  });

  describe('connecting a new account', () => {
    const expectNoWayToEnterAKey = () => {
      expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('סוד API')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('מזהה חשבון המשנה')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'חיבור חשבון' })).not.toBeInTheDocument();
    };

    it('takes no key here, and points to the strategies where the guided flow starts', async () => {
      const client = renderPage();
      await waitForLoaded();

      expectNoWayToEnterAKey();
      expect(screen.getByRole('link', { name: 'לאסטרטגיות' })).toHaveAttribute(
        'href',
        '/strategies',
      );
      expect(client.createExchangeAccount).not.toHaveBeenCalled();
    });

    it('keeps the same pointer, and still no key form, next to existing accounts', async () => {
      const client = createFakeBotsClient();
      client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount()]);
      renderPage(client);
      await waitForLoaded();

      expectNoWayToEnterAKey();
      expect(screen.getByRole('link', { name: 'לאסטרטגיות' })).toHaveAttribute(
        'href',
        '/strategies',
      );
    });

    it('still points to the strategies when the list could not be loaded', async () => {
      const client = createFakeBotsClient();
      client.listExchangeAccounts.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expectNoWayToEnterAKey();
      expect(screen.getByRole('link', { name: 'לאסטרטגיות' })).toBeInTheDocument();
    });
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when deleting reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount()]);
    client.deleteExchangeAccount.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when renaming reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount()]);
    client.renameExchangeAccount.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    const input = screen.getByLabelText('שם חדש לחשבון');
    await userEvent.clear(input);
    await userEvent.type(input, 'שם חדש');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('shows why an account cannot be deleted while a bot still runs on it', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount({ label: 'חשבון פעיל' })]);
    client.deleteExchangeAccount.mockRejectedValue(
      new ApiError(409, 'EXCHANGE_ACCOUNT_CONNECTED', 'x'),
    );
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('שיש עליו בוט');
    // Refused, so it stays in the list and the user can try again or cancel.
    expect(screen.getByText('חשבון פעיל')).toBeInTheDocument();
  });

  it('deletes an account only after confirming', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount({ label: 'לוחיצה' })]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    expect(client.deleteExchangeAccount).not.toHaveBeenCalled();
    // The trigger unmounts; focus lands on the safe choice instead of falling back to <body>.
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.getByText('לוחיצה')).toBeInTheDocument();
    expect(client.deleteExchangeAccount).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    await waitFor(() => expect(client.deleteExchangeAccount).toHaveBeenCalledWith('acct-1'));
    expect(screen.queryByText('לוחיצה')).not.toBeInTheDocument();
  });

  it('renames an account only after confirming the new label', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'שם ישן' }),
    ]);
    client.renameExchangeAccount.mockResolvedValue(
      sampleExchangeAccount({ id: 'acct-1', label: 'שם חדש' }),
    );
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    expect(client.renameExchangeAccount).not.toHaveBeenCalled();

    const input = screen.getByLabelText('שם חדש לחשבון');
    expect(input).toHaveFocus();
    await userEvent.clear(input);
    await userEvent.type(input, 'שם חדש');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(client.renameExchangeAccount).toHaveBeenCalledWith('acct-1', 'שם חדש');
    expect(await screen.findByText('שם חדש')).toBeInTheDocument();
  });

  it('rejects an empty label without calling the API', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount({ id: 'acct-1' })]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.clear(screen.getByLabelText('שם חדש לחשבון'));
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(screen.getByLabelText('שם חדש לחשבון')).toHaveAccessibleDescription(
      'נא להזין שם לחשבון',
    );
    expect(client.renameExchangeAccount).not.toHaveBeenCalled();
  });
});
