import { screen, waitFor, waitForElementToBeRemoved } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import {
  createFakeBotsClient,
  sampleCatalogBot,
  sampleConnection,
  sampleExchangeAccount,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { ConnectionsPage } from './ConnectionsPage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/connections" element={<ConnectionsPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/connections', botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

describe('ConnectionsPage', () => {
  it('shows a spinner, then the empty state when there are no connections', async () => {
    renderPage();

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByText(/עדיין אין לך חיבורים/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'עברו לקטלוג הבוטים' })).toHaveAttribute(
      'href',
      '/bots',
    );
  });

  it('lists a connection with the bot name and account label', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      sampleConnection({ botId: 'bot-1', exchangeAccountId: 'acct-1' }),
    ]);
    client.listBots.mockResolvedValue([sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' })]);
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'חשבון ראשי' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('BTC 1D')).toBeInTheDocument();
    expect(screen.getByText('חשבון ראשי')).toBeInTheDocument();
    expect(screen.getByText('פעיל')).toBeInTheDocument();
  });

  it('falls back to a generic name for a bot no longer in the catalog', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      sampleConnection({ botId: 'retired-bot', exchangeAccountId: 'deleted-acct' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('בוט שהוסר מהקטלוג')).toBeInTheDocument();
    expect(screen.getByText('חשבון שנמחק')).toBeInTheDocument();
  });

  it('toggles between active and paused', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([sampleConnection({ status: 'active' })]);
    client.changeConnectionStatus.mockResolvedValue(sampleConnection({ status: 'paused' }));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'השהיה' }));

    expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'paused');
    expect(await screen.findByText('מושהה')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'הפעלה' })).toBeInTheDocument();
  });

  it('blocks resuming a paused connection whose exchange account is unusable', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      sampleConnection({ status: 'paused', exchangeAccountId: 'acct-1' }),
    ]);
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', isUsable: false }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('button', { name: 'הפעלה' })).toBeDisabled();
    expect(screen.getByText(/חשבון הבורסה אינו תקין כרגע/)).toBeInTheDocument();
  });

  it('still lets an active connection on an unusable account be paused, then blocks resuming', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      sampleConnection({ status: 'active', exchangeAccountId: 'acct-1' }),
    ]);
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', isUsable: false }),
    ]);
    client.changeConnectionStatus.mockResolvedValue(
      sampleConnection({ status: 'paused', exchangeAccountId: 'acct-1' }),
    );
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('button', { name: 'השהיה' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'השהיה' }));

    expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'paused');
    expect(await screen.findByText('מושהה')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'הפעלה' })).toBeDisabled();
  });

  it('shows a disabled connection with its reason and no actions', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      sampleConnection({ status: 'disabled', disabledReason: 'המפתח כבר אינו תקין' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('מושבת')).toBeInTheDocument();
    expect(screen.getByText('המפתח כבר אינו תקין')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'השהיה' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ניתוק' })).not.toBeInTheDocument();
  });

  it('disconnects only after confirming', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([sampleConnection()]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'ניתוק' }));
    expect(client.deleteConnection).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.getByText('פעיל')).toBeInTheDocument();
    expect(client.deleteConnection).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'ניתוק' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, לנתק' }));

    await waitFor(() => expect(client.deleteConnection).toHaveBeenCalledWith('conn-1'));
    expect(screen.queryByText('פעיל')).not.toBeInTheDocument();
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when a row action reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([sampleConnection({ status: 'active' })]);
    client.changeConnectionStatus.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'השהיה' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('shows a generic error when the connections cannot be loaded', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client);
    await waitForLoaded();

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
  });
});
