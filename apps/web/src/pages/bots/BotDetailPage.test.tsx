import { screen, waitForElementToBeRemoved } from '@testing-library/react';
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
import { BotDetailPage } from './BotDetailPage.js';

const renderPage = (botsClient = createFakeBotsClient(), route = '/bots/bot-1') => {
  renderApp(
    <Routes>
      <Route path="/bots/:id" element={<BotDetailPage />} />
      <Route path="/exchange-accounts" element={<p>exchange accounts page</p>} />
      <Route path="/connections" element={<p>connections page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

describe('BotDetailPage', () => {
  it('shows a spinner, then the bot details', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D', description: 'קונה נמוך, מוכר גבוה' }),
    );
    client.listExchangeAccounts.mockResolvedValue([]);
    renderPage(client);

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'BTC 1D' })).toBeInTheDocument();
    expect(screen.getByText('קונה נמוך, מוכר גבוה')).toBeInTheDocument();
  });

  it('shows "not found" for a bot the API refuses (draft, retired, or unknown)', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
    renderPage(client);

    expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
  });

  it('offers to add an exchange account when none is eligible', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ supportedExchanges: ['binance'] }));
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ exchange: 'binance', isUsable: false }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('link', { name: 'הוספת חשבון בורסה' })).toHaveAttribute(
      'href',
      '/exchange-accounts',
    );
    expect(screen.queryByRole('button', { name: 'חיבור' })).not.toBeInTheDocument();
  });

  it('only offers usable accounts on an exchange the bot supports', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ supportedExchanges: ['binance'] }));
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'good', label: 'מתאים', exchange: 'binance', isUsable: true }),
      sampleExchangeAccount({
        id: 'broken',
        label: 'לא תקין',
        exchange: 'binance',
        isUsable: false,
      }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('option', { name: 'מתאים' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'לא תקין' })).not.toBeInTheDocument();
  });

  it('connects and moves on to the connections page', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', supportedExchanges: ['binance'] }),
    );
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'החשבון שלי', exchange: 'binance' }),
    ]);
    client.createConnection.mockResolvedValue(sampleConnection());
    renderPage(client);
    await waitForLoaded();

    await userEvent.selectOptions(screen.getByLabelText('חשבון בורסה'), 'החשבון שלי');
    await userEvent.click(screen.getByRole('button', { name: 'חיבור' }));

    expect(client.createConnection).toHaveBeenCalledWith({
      botId: 'bot-1',
      exchangeAccountId: 'acct-1',
    });
    expect(await screen.findByText('connections page')).toBeInTheDocument();
  });

  it('shows a friendly message when the connection is refused', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ supportedExchanges: ['binance'] }));
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'החשבון שלי', exchange: 'binance' }),
    ]);
    client.createConnection.mockRejectedValue(new ApiError(409, 'ALREADY_CONNECTED_TO_BOT', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.selectOptions(screen.getByLabelText('חשבון בורסה'), 'החשבון שלי');
    await userEvent.click(screen.getByRole('button', { name: 'חיבור' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('כבר יש לכם חיבור לבוט הזה');
  });

  it('offers no connect form for a paused bot, even with an eligible account', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ status: 'paused', supportedExchanges: ['binance'] }),
    );
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ exchange: 'binance', isUsable: true }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('הבוט מושהה כרגע, ולכן אי אפשר להתחבר אליו.')).toBeInTheDocument();
    expect(screen.queryByLabelText('חשבון בורסה')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'חיבור' })).not.toBeInTheDocument();
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});
