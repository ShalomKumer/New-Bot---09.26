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
  'האסטרטגיה הושבתה על ידי מנהל ואינה פעילה יותר: היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק.';
const CONNECTIVITY_NOTE =
  'האתר לא מצליח להתחבר לתת-החשבון (ייתכן שהמפתח שונה, בוטל או שההרשאות הוסרו), ולכן הבוט לא יכול לפעול. בדקו את החשבון תחת "חשבונות בורסה".';
const STRATEGY_BACK_NOTE = 'האסטרטגיה חזרה לפעילות. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';
const MANAGE_YOURSELF =
  'מעתה האתר לא מבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';

const switchOf = (name: string) => screen.getByRole('switch', { name });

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

  it('lists a running bot with its strategy name and account, and an "on" switch named after it', async () => {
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
    expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('פעיל')).toBeInTheDocument();
    expect(screen.queryByText('האסטרטגיה הושבתה')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText(MANAGE_YOURSELF)).not.toBeInTheDocument();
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

    expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
    expect(switchOf('ETH 4H')).toHaveAttribute('aria-checked', 'false');
  });

  describe('turning a bot off', () => {
    it('asks first - and warns that the sub-account becomes theirs to manage - before doing anything', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy())]);
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
      expect(screen.getByText(/לכבות את הבוט\?/)).toHaveTextContent(MANAGE_YOURSELF);
      expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-disabled', 'true');
    });

    it('backs out without touching the bot', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy())]);
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
      expect(switchOf('BTC 1D')).not.toHaveAttribute('aria-disabled');
    });

    it('turns it off for this user only once confirmed, and keeps the warning on the stopped bot', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy(), { status: 'active' })]);
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'paused' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(screen.getByRole('button', { name: 'כן, לכבות' }));

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'paused');
      await waitFor(() => expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false'));
      expect(screen.getByText('לא פעיל')).toBeInTheDocument();
      expect(screen.getByText(MANAGE_YOURSELF)).toBeInTheDocument();
      expect(screen.queryByText(/לכבות את הבוט\?/)).not.toBeInTheDocument();
      // Only this connection is touched - never the strategy itself.
      expect(client.admin.changeBotStatus).not.toHaveBeenCalled();
    });

    it('is reachable from the keyboard', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy())]);
      renderPage(client);
      await waitForLoaded();

      switchOf('BTC 1D').focus();
      await userEvent.keyboard(' ');

      expect(screen.getByRole('button', { name: 'כן, לכבות' })).toBeInTheDocument();
    });

    it('shows why it failed and leaves the bot on', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy())]);
      client.changeConnectionStatus.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(screen.getByRole('button', { name: 'כן, לכבות' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
    });
  });

  describe('turning a bot on', () => {
    it('is immediate - starting a bot needs no warning - and only touches this connection', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy(), { status: 'paused' })]);
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'active' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'active');
      await waitFor(() => expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true'));
      expect(screen.queryByText(MANAGE_YOURSELF)).not.toBeInTheDocument();
    });

    it('shows why it was refused and leaves the bot off', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy(), { status: 'paused' })]);
      client.changeConnectionStatus.mockRejectedValue(new ApiError(409, 'BOT_NOT_ACTIVE', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(await screen.findByRole('alert')).toHaveTextContent('האסטרטגיה אינה פעילה כרגע');
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false');
    });
  });

  describe('a strategy an admin switched off', () => {
    it.each(['paused', 'retired'] as const)(
      'says so - a badge, the reason, the warning, and a notice above the list - when it is %s',
      async (status) => {
        const client = createFakeBotsClient();
        client.listConnections.mockResolvedValue([
          withStrategy(strategy({ status }), {
            status: 'paused',
            pauseReason: 'strategy_deactivated',
          }),
        ]);
        renderPage(client);
        await waitForLoaded();

        expect(screen.getByText('האסטרטגיה הושבתה')).toBeInTheDocument();
        expect(screen.getByText(STRATEGY_OFF_NOTE)).toBeInTheDocument();
        expect(screen.getByText(MANAGE_YOURSELF)).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(
          'אסטרטגיה אחת או יותר הושבתו על ידי מנהל',
        );
      },
    );

    it.each(['active', 'paused'] as const)(
      'shows a bot stored as %s as off, not "פעיל", because nothing trades on a dead strategy',
      async (stored) => {
        const client = createFakeBotsClient();
        client.listConnections.mockResolvedValue([
          withStrategy(strategy({ status: 'paused' }), { status: stored }),
        ]);
        renderPage(client);
        await waitForLoaded();

        expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false');
        expect(screen.getByText('לא פעיל')).toBeInTheDocument();
        expect(screen.queryByText('פעיל')).not.toBeInTheDocument();
      },
    );

    it('holds the switch - focusable, with the reason as its description - and does nothing when pressed', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ status: 'paused' }), {
          status: 'paused',
          pauseReason: 'strategy_deactivated',
        }),
      ]);
      renderPage(client);
      await waitForLoaded();

      const toggle = switchOf('BTC 1D');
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

  describe('a strategy that came back after being switched off', () => {
    it('tells the user their bot stayed off and that only they can turn it on', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { status: 'paused', pauseReason: 'strategy_deactivated' }),
      ]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText(STRATEGY_BACK_NOTE)).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('חזרה לפעילות');
      expect(screen.getByText(MANAGE_YOURSELF)).toBeInTheDocument();
      expect(switchOf('BTC 1D')).not.toHaveAttribute('aria-disabled');
    });

    it('lets them turn it on', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { status: 'paused', pauseReason: 'strategy_deactivated' }),
      ]);
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'active' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'active');
      await waitFor(() => expect(screen.queryByText(STRATEGY_BACK_NOTE)).not.toBeInTheDocument());
    });

    it('says nothing about a strategy coming back to a user who paused their own bot', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy(), { status: 'paused' })]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.queryByText(STRATEGY_BACK_NOTE)).not.toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });

  describe('no link between the site and the sub-account', () => {
    it('says so, shows the bot as not running, and holds the switch, whatever was stored', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { status: 'active', exchangeAccountId: 'acct-1' }),
      ]);
      client.listExchangeAccounts.mockResolvedValue([
        sampleExchangeAccount({ id: 'acct-1', isUsable: false }),
      ]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText('אין קישוריות')).toBeInTheDocument();
      expect(screen.getByText(CONNECTIVITY_NOTE)).toBeInTheDocument();
      expect(screen.getByText(MANAGE_YOURSELF)).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('לא מצליח להתחבר');
      const toggle = switchOf('BTC 1D');
      expect(toggle).toHaveAttribute('aria-checked', 'false');
      expect(toggle).toHaveAttribute('aria-disabled', 'true');
      expect(toggle).toHaveAccessibleDescription(CONNECTIVITY_NOTE);
    });

    it('will not turn a paused bot on', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { status: 'paused', exchangeAccountId: 'acct-1' }),
      ]);
      client.listExchangeAccounts.mockResolvedValue([
        sampleExchangeAccount({ id: 'acct-1', isUsable: false }),
      ]);
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('does not claim a problem for an account that was deleted', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { exchangeAccountId: 'gone' }),
      ]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText('חשבון שנמחק')).toBeInTheDocument();
      expect(screen.queryByText('אין קישוריות')).not.toBeInTheDocument();
    });
  });

  it('shows a system-disabled bot with its reason, the warning and no switch, but it can still be deleted', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      withStrategy(strategy(), { status: 'disabled', disabledReason: 'המפתח כבר אינו תקין' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('מושבת')).toBeInTheDocument();
    expect(screen.getByText('המפתח כבר אינו תקין')).toBeInTheDocument();
    expect(screen.getByText(MANAGE_YOURSELF)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'מחיקה' })).toBeInTheDocument();
  });

  it('deletes only after confirming, warns about the sub-account, and puts focus on the safe choice', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    expect(client.deleteConnection).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();
    expect(screen.getByText('למחוק את הבוט? חשבון הבורסה ישוחרר.')).toBeInTheDocument();
    expect(screen.getByText(MANAGE_YOURSELF)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(switchOf('BTC 1D')).toBeInTheDocument();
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
    await userEvent.click(switchOf('BTC 1D'));

    expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    expect(screen.queryByText(/לכבות את הבוט\?/)).not.toBeInTheDocument();
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when a row action reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy(), { status: 'paused' })]);
    client.changeConnectionStatus.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(switchOf('BTC 1D'));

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
