import { screen, waitFor, waitForElementToBeRemoved } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Connection, ConnectionBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import {
  createFakeBotsClient,
  sampleConnection,
  sampleExchangeAccount,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { MyBotsPage } from './MyBotsPage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/bots" element={<MyBotsPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/bots', botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

const strategy = (overrides: Partial<ConnectionBot> = {}): ConnectionBot => ({
  id: 'bot-1',
  name: 'BTC 1D',
  symbol: 'BTCUSDT',
  timeframe: '1D',
  status: 'active',
  ...overrides,
});

const withStrategy = (bot: ConnectionBot | null, overrides: Partial<Connection> = {}): Connection =>
  sampleConnection({ bot, ...overrides });

const STRATEGY_OFF_NOTE =
  'האסטרטגיה הושבתה על ידי מנהל ואינה פעילה יותר: היא לא שולחת אותות קנייה ומכירה, ולכן הבוט לא סוחר.';

describe('MyBotsPage', () => {
  it('shows a spinner, then the empty state pointing at the strategies', async () => {
    renderPage();

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'בוטים' })).toBeInTheDocument();
    expect(screen.getByText(/עדיין אין לך בוטים/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'עברו לאסטרטגיות' })).toHaveAttribute(
      'href',
      '/strategies',
    );
  });

  it('lists a bot with its strategy name and account, and an "on" switch named after it', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      withStrategy(strategy(), { exchangeAccountId: 'acct-1' }),
    ]);
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'חשבון ראשי' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('BTC 1D')).toBeInTheDocument();
    expect(screen.getByText('חשבון ראשי')).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'BTC 1D' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('פעיל')).toBeInTheDocument();
    expect(screen.queryByText('האסטרטגיה הושבתה')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('gives every bot its own switch, named by its strategy', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D' }), { id: 'conn-1', botId: 'bot-1' }),
      withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), {
        id: 'conn-2',
        botId: 'bot-2',
        exchangeAccountId: 'acct-2',
        status: 'paused',
      }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('switch', { name: 'BTC 1D' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'ETH 4H' })).toHaveAttribute('aria-checked', 'false');
  });

  it('turns a bot off and on for this user only, through the switch', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy(), { status: 'active' })]);
    client.changeConnectionStatus
      .mockResolvedValueOnce(withStrategy(strategy(), { status: 'paused' }))
      .mockResolvedValueOnce(withStrategy(strategy(), { status: 'active' }));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('switch', { name: 'BTC 1D' }));

    expect(client.changeConnectionStatus).toHaveBeenLastCalledWith('conn-1', 'paused');
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'BTC 1D' })).toHaveAttribute(
        'aria-checked',
        'false',
      ),
    );
    expect(screen.getByText('לא פעיל')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('switch', { name: 'BTC 1D' }));

    expect(client.changeConnectionStatus).toHaveBeenLastCalledWith('conn-1', 'active');
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'BTC 1D' })).toHaveAttribute(
        'aria-checked',
        'true',
      ),
    );
    // Only this connection is touched - never the strategy itself.
    expect(client.admin.changeBotStatus).not.toHaveBeenCalled();
  });

  it('works from the keyboard', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    client.changeConnectionStatus.mockResolvedValue(withStrategy(strategy(), { status: 'paused' }));
    renderPage(client);
    await waitForLoaded();

    screen.getByRole('switch', { name: 'BTC 1D' }).focus();
    await userEvent.keyboard(' ');

    expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'paused');
  });

  it('shows why a switch failed, and leaves it where it was', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    client.changeConnectionStatus.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('switch', { name: 'BTC 1D' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
    expect(screen.getByRole('switch', { name: 'BTC 1D' })).toHaveAttribute('aria-checked', 'true');
  });

  describe('a strategy an admin switched off', () => {
    it.each(['paused', 'retired'] as const)(
      'says so - a badge, the reason, and a notice above the list - when it is %s',
      async (status) => {
        const client = createFakeBotsClient();
        client.listConnections.mockResolvedValue([withStrategy(strategy({ status }))]);
        renderPage(client);
        await waitForLoaded();

        expect(screen.getByText('האסטרטגיה הושבתה')).toBeInTheDocument();
        expect(screen.getByText(STRATEGY_OFF_NOTE)).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(
          'אסטרטגיה אחת או יותר הושבתו על ידי מנהל',
        );
      },
    );

    it('still lets the user turn their bot off, then holds it off with the reason', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ status: 'paused' }), { status: 'active' }),
      ]);
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy({ status: 'paused' }), { status: 'paused' }),
      );
      renderPage(client);
      await waitForLoaded();

      const toggle = screen.getByRole('switch', { name: 'BTC 1D' });
      expect(toggle).not.toHaveAttribute('aria-disabled');
      await userEvent.click(toggle);

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'paused');
      await waitFor(() =>
        expect(screen.getByRole('switch', { name: 'BTC 1D' })).toHaveAttribute(
          'aria-disabled',
          'true',
        ),
      );
    });

    it('will not turn a bot on while its strategy is off - focusable, with the reason as its description', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ status: 'paused' }), { status: 'paused' }),
      ]);
      renderPage(client);
      await waitForLoaded();

      const toggle = screen.getByRole('switch', { name: 'BTC 1D' });
      expect(toggle).toHaveAttribute('aria-disabled', 'true');
      expect(toggle).not.toBeDisabled();
      expect(toggle).toHaveAccessibleDescription(STRATEGY_OFF_NOTE);

      await userEvent.click(toggle);
      toggle.focus();
      await userEvent.keyboard(' ');

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('falls back to a generic name when the strategy is gone altogether', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(null)]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText('אסטרטגיה שהוסרה')).toBeInTheDocument();
      expect(screen.getByText('האסטרטגיה הושבתה')).toBeInTheDocument();
    });

    it('does not show the notice when every strategy is active', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy())]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.queryByText(/הושבתו על ידי מנהל/)).not.toBeInTheDocument();
    });
  });

  describe('an exchange account the exchange flagged as unusable', () => {
    it('blocks turning a paused bot on, and says why', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { status: 'paused', exchangeAccountId: 'acct-1' }),
      ]);
      client.listExchangeAccounts.mockResolvedValue([
        sampleExchangeAccount({ id: 'acct-1', isUsable: false }),
      ]);
      renderPage(client);
      await waitForLoaded();

      const toggle = screen.getByRole('switch', { name: 'BTC 1D' });
      expect(toggle).toHaveAttribute('aria-disabled', 'true');
      expect(toggle).toHaveAccessibleDescription(/חשבון הבורסה אינו תקין כרגע/);
    });

    it('still lets an active bot be turned off, then blocks turning it back on', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { status: 'active', exchangeAccountId: 'acct-1' }),
      ]);
      client.listExchangeAccounts.mockResolvedValue([
        sampleExchangeAccount({ id: 'acct-1', isUsable: false }),
      ]);
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'paused', exchangeAccountId: 'acct-1' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('switch', { name: 'BTC 1D' }));

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'paused');
      await waitFor(() =>
        expect(screen.getByRole('switch', { name: 'BTC 1D' })).toHaveAttribute(
          'aria-disabled',
          'true',
        ),
      );
    });
  });

  it('shows a system-disabled bot with its reason and no switch, but it can still be deleted', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      withStrategy(strategy(), { status: 'disabled', disabledReason: 'המפתח כבר אינו תקין' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('מושבת')).toBeInTheDocument();
    expect(screen.getByText('המפתח כבר אינו תקין')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'מחיקה' })).toBeInTheDocument();
  });

  it('deletes only after confirming, and puts focus on the safe choice', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    expect(client.deleteConnection).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();
    expect(screen.getByText('למחוק את הבוט? חשבון הבורסה ישוחרר.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.getByRole('switch', { name: 'BTC 1D' })).toBeInTheDocument();
    expect(client.deleteConnection).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    await waitFor(() => expect(client.deleteConnection).toHaveBeenCalledWith('conn-1'));
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByText(/עדיין אין לך בוטים/)).toBeInTheDocument();
  });

  it('does not switch a bot while its delete is being confirmed', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    await userEvent.click(screen.getByRole('switch', { name: 'BTC 1D' }));

    expect(client.changeConnectionStatus).not.toHaveBeenCalled();
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when a row action reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    client.changeConnectionStatus.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('switch', { name: 'BTC 1D' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('shows a generic error when the bots cannot be loaded', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client);
    await waitForLoaded();

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
  });
});
