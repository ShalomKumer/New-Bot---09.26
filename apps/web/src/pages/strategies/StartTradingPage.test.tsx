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
import { StartTradingPage } from './StartTradingPage.js';

const renderPage = (botsClient = createFakeBotsClient(), route = '/strategies/bot-1/start') => {
  renderApp(
    <Routes>
      <Route path="/strategies/:id/start" element={<StartTradingPage />} />
      <Route path="/strategies/:id" element={<p>strategy page</p>} />
      <Route path="/exchange-accounts" element={<p>exchange accounts page</p>} />
      <Route path="/bots" element={<p>my bots page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

describe('StartTradingPage', () => {
  it('shows a spinner, then which strategy the user is starting', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    client.listExchangeAccounts.mockResolvedValue([]);
    renderPage(client);

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'התחלת מסחר' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'BTC 1D' })).toHaveAttribute(
      'href',
      '/strategies/bot-1',
    );
  });

  it('shows "not found" for a strategy the API refuses (inactive, draft or unknown)', async () => {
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
    expect(screen.queryByRole('button', { name: 'להתחיל לסחור' })).not.toBeInTheDocument();
  });

  it('only offers usable accounts on an exchange the strategy supports', async () => {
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

  it('tells the user, before they start, what the bot depends on and what becomes theirs', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', supportedExchanges: ['binance'] }),
    );
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'free', exchange: 'binance' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('הבוט פועל רק כל עוד האתר מחובר לתת-החשבון');
    expect(notice).toHaveTextContent('אם מנהל ישבית את האסטרטגיה, הבוט יופסק');
    expect(notice).toHaveTextContent('האתר לא מבצע עבורכם כניסות ויציאות מפוזיציות');
    expect(notice).toHaveTextContent('באחריותכם');
  });

  it('does not offer an account that already runs another bot', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', supportedExchanges: ['binance'] }),
    );
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'busy', label: 'תפוס', exchange: 'binance' }),
      sampleExchangeAccount({ id: 'free', label: 'פנוי', exchange: 'binance' }),
    ]);
    client.listConnections.mockResolvedValue([
      sampleConnection({ botId: 'other-bot', exchangeAccountId: 'busy' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('option', { name: 'פנוי' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'תפוס' })).not.toBeInTheDocument();
  });

  it('says so, and offers no form, when every account is busy', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', supportedExchanges: ['binance'] }),
    );
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'busy', exchange: 'binance' }),
    ]);
    client.listConnections.mockResolvedValue([
      sampleConnection({ botId: 'other-bot', exchangeAccountId: 'busy' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText(/אין לך תת-חשבון פנוי ומתאים/)).toBeInTheDocument();
    expect(screen.queryByLabelText('חשבון בורסה')).not.toBeInTheDocument();
  });

  it('points to "my bots" instead of a form when the user already runs this strategy', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', supportedExchanges: ['binance'] }),
    );
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'free', exchange: 'binance' }),
    ]);
    client.listConnections.mockResolvedValue([
      sampleConnection({ botId: 'bot-1', exchangeAccountId: 'busy' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText(/כבר יש לך בוט על האסטרטגיה הזו/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לבוטים שלי' })).toHaveAttribute('href', '/bots');
    expect(screen.queryByLabelText('חשבון בורסה')).not.toBeInTheDocument();
  });

  it('starts the bot on the chosen account and moves on to "my bots"', async () => {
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

    const submit = screen.getByRole('button', { name: 'להתחיל לסחור' });
    expect(submit).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('חשבון בורסה'), 'החשבון שלי');
    await userEvent.click(submit);

    expect(client.createConnection).toHaveBeenCalledWith({
      botId: 'bot-1',
      exchangeAccountId: 'acct-1',
    });
    expect(await screen.findByText('my bots page')).toBeInTheDocument();
  });

  it('shows a friendly message when starting is refused', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ supportedExchanges: ['binance'] }));
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'החשבון שלי', exchange: 'binance' }),
    ]);
    client.createConnection.mockRejectedValue(new ApiError(409, 'ALREADY_CONNECTED_TO_BOT', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.selectOptions(screen.getByLabelText('חשבון בורסה'), 'החשבון שלי');
    await userEvent.click(screen.getByRole('button', { name: 'להתחיל לסחור' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('כבר יש לכם בוט על האסטרטגיה הזו');
  });

  it('offers no form for a strategy that is not active, even with an eligible account', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ status: 'paused', supportedExchanges: ['binance'] }),
    );
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ exchange: 'binance', isUsable: true }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(
      screen.getByText('האסטרטגיה אינה פעילה כרגע, ולכן אי אפשר להתחיל לסחור בה.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('חשבון בורסה')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'להתחיל לסחור' })).not.toBeInTheDocument();
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});
