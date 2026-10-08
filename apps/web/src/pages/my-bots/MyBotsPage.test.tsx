import { screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useParams } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Connection, ConnectionBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import {
  createFakeBotsClient,
  sampleConnection,
  sampleConnectionAccount,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { MyBotsPage } from './MyBotsPage.js';

const SwitchPageStandIn = () => <p>switch page {useParams().id}</p>;

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/bots" element={<MyBotsPage />} />
      <Route path="/bots/:id/switch-account" element={<SwitchPageStandIn />} />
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
  supportedExchanges: ['binance'],
  ...overrides,
});

const withStrategy = (bot: ConnectionBot | null, overrides: Partial<Connection> = {}): Connection =>
  sampleConnection({ bot, ...overrides });

const STRATEGY_OFF_NOTE =
  'האסטרטגיה הושבתה על ידי מנהל ואינה פעילה יותר: היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק.';
const CONNECTIVITY_NOTE =
  'האתר לא מצליח להתחבר לתת-החשבון (ייתכן שהמפתח שונה, בוטל או שההרשאות הוסרו), ולכן הבוט לא יכול לפעול. בדקו את המפתח וההרשאות אצל הבורסה, או החליפו את המפתח של הבוט.';
const DELETE_NOTE =
  'למחוק את הבוט? תת-החשבון והמפתח שלו יימחקו מהאתר. מומלץ למחוק את המפתח גם בבורסה.';
const KEY_REPLACED_NOTE = 'המפתח הוחלף. המפתח הישן עדיין תקף בבורסה - מחקו אותו שם.';
const STRATEGY_BACK_NOTE = 'האסטרטגיה חזרה לפעילות. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';
const MANAGE_YOURSELF =
  'מעתה האתר לא מבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';

const switchOf = (name: string) => screen.getByRole('switch', { name });

/** The page's one polite live region: what a screen reader is told about a silent change. */
const announcement = () => document.querySelector('.sr-only[aria-live]');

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

  it('lists a running bot with its strategy name and sub-account, and an "on" switch named after it', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      withStrategy(strategy(), { account: sampleConnectionAccount({ label: 'חשבון ראשי' }) }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('BTC 1D')).toBeInTheDocument();
    // Which exchange it is on, and what the user calls the sub-account.
    expect(screen.getByText('Binance · חשבון ראשי')).toBeInTheDocument();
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
    const unusable = (overrides: Parameters<typeof sampleConnection>[0] = {}) =>
      withStrategy(strategy(), {
        account: sampleConnectionAccount({ isUsable: false }),
        ...overrides,
      });

    it('says so, shows the bot as not running, and holds the switch, whatever was stored', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([unusable({ status: 'active' })]);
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

    it('does not send the user to a page that is gone', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([unusable()]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.queryByText(/חשבונות בורסה/)).not.toBeInTheDocument();
    });

    it('will not turn a paused bot on', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([unusable({ status: 'paused' })]);
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('says nothing about connectivity for a bot the system disabled', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([unusable({ status: 'disabled' })]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.queryByText('אין קישוריות')).not.toBeInTheDocument();
      expect(screen.queryByText(CONNECTIVITY_NOTE)).not.toBeInTheDocument();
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

  it('deletes only after confirming, says the key goes with it, and puts focus on the safe choice', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    expect(client.deleteConnection).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();
    expect(screen.getByText(DELETE_NOTE)).toBeInTheDocument();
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

  describe('renaming the sub-account', () => {
    const oneBot = (label = 'שם ישן') => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { account: sampleConnectionAccount({ label }) }),
      ]);
      return client;
    };

    it('opens a field with the current name, focused, and touches nothing until saved', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));

      const input = screen.getByLabelText('שם חדש לתת-החשבון');
      expect(input).toHaveValue('שם ישן');
      expect(input).toHaveFocus();
      expect(client.renameConnectionAccount).not.toHaveBeenCalled();
      // No way to delete from inside the rename.
      expect(screen.queryByRole('button', { name: 'מחיקה' })).not.toBeInTheDocument();
    });

    it('saves the trimmed name, shows it, and puts focus back on the button that opened it', async () => {
      const client = oneBot();
      client.renameConnectionAccount.mockResolvedValue(
        withStrategy(strategy(), { account: sampleConnectionAccount({ label: 'שם חדש' }) }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      const input = screen.getByLabelText('שם חדש לתת-החשבון');
      await userEvent.clear(input);
      await userEvent.type(input, '  שם חדש  ');
      await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

      expect(client.renameConnectionAccount).toHaveBeenCalledWith('conn-1', 'שם חדש');
      expect(await screen.findByText('Binance · שם חדש')).toBeInTheDocument();
      const trigger = screen.getByRole('button', { name: 'שינוי שם התת-חשבון' });
      await waitFor(() => expect(trigger).toHaveFocus());
    });

    it('backs out without calling the API, and puts focus back too', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.type(screen.getByLabelText('שם חדש לתת-החשבון'), ' בדיקה');
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      expect(client.renameConnectionAccount).not.toHaveBeenCalled();
      expect(screen.getByText('Binance · שם ישן')).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' })).toHaveFocus(),
      );
    });

    it('starts again from the current name after a cancelled edit', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.type(screen.getByLabelText('שם חדש לתת-החשבון'), ' בדיקה');
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));

      expect(screen.getByLabelText('שם חדש לתת-החשבון')).toHaveValue('שם ישן');
    });

    it('rejects an empty name without calling the API', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.clear(screen.getByLabelText('שם חדש לתת-החשבון'));
      await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

      expect(screen.getByLabelText('שם חדש לתת-החשבון')).toHaveAccessibleDescription(
        'נא להזין שם לתת-החשבון',
      );
      expect(client.renameConnectionAccount).not.toHaveBeenCalled();
    });

    it('cancels on Escape, without calling the API, and puts focus back on the button', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.type(screen.getByLabelText('שם חדש לתת-החשבון'), ' בדיקה');
      await userEvent.keyboard('{Escape}');

      expect(client.renameConnectionAccount).not.toHaveBeenCalled();
      expect(screen.getByText('Binance · שם ישן')).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' })).toHaveFocus(),
      );
    });

    it('holds the on/off switch while the name is being edited, so two forms never stack', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.click(switchOf('BTC 1D'));

      expect(switchOf('BTC 1D')).toHaveAttribute('aria-disabled', 'true');
      expect(screen.queryByText(/לכבות את הבוט\?/)).not.toBeInTheDocument();
      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('keeps the field open, with the reason, when saving fails', async () => {
      const client = oneBot();
      client.renameConnectionAccount.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.type(screen.getByLabelText('שם חדש לתת-החשבון'), ' חדש');
      await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

      expect(await screen.findByLabelText('שם חדש לתת-החשבון')).toHaveAccessibleDescription(
        'משהו השתבש. נסו שוב',
      );
      expect(screen.getByLabelText('שם חדש לתת-החשבון')).toHaveValue('שם ישן חדש');
    });

    it('is still possible for a bot the system disabled', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy(), { status: 'disabled' })]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' })).toBeInTheDocument();
    });

    it('redirects to /verify-email when saving reports an unverified email', async () => {
      const client = oneBot();
      client.renameConnectionAccount.mockRejectedValue(
        new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.type(screen.getByLabelText('שם חדש לתת-החשבון'), ' חדש');
      await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });
  });

  describe('replacing the key', () => {
    const keyOf = () => screen.getByLabelText('מפתח API חדש');
    const secretOf = () => screen.getByLabelText('סוד API חדש');
    const openForm = () => userEvent.click(screen.getByRole('button', { name: 'החלפת מפתח' }));
    const fillAndSend = async () => {
      await userEvent.type(keyOf(), 'a-brand-new-key');
      await userEvent.type(secretOf(), 'a-brand-new-secret');
      // The card's own "החלפת מפתח" opener is hidden while the form is open, but with several
      // cards the other cards still have one: ask the form for its button.
      await userEvent.click(
        within(screen.getByRole('form', { name: /החלפת מפתח/ })).getByRole('button', {
          name: 'החלפת מפתח',
        }),
      );
    };

    const oneBot = (overrides: Partial<Connection> = {}) => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy(), overrides)]);
      return client;
    };

    it('opens a form for the key and the secret, focused, and sends nothing until submitted', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();

      expect(keyOf()).toHaveFocus();
      expect(secretOf()).toHaveAttribute('type', 'password');
      expect(client.replaceConnectionKey).not.toHaveBeenCalled();
      expect(
        screen.getByRole('form', { name: /החלפת מפתח לתת-החשבון "חשבון בוט BTC"/ }),
      ).toBeInTheDocument();
    });

    it('keeps the card to one form at a time: the other actions and the switch step aside', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();

      expect(screen.queryByRole('button', { name: 'שינוי שם התת-חשבון' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'מחיקה' })).not.toBeInTheDocument();
      await userEvent.click(switchOf('BTC 1D'));
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-disabled', 'true');
      expect(screen.queryByText(/לכבות את הבוט\?/)).not.toBeInTheDocument();
      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('sends the key, closes the form, puts focus back, and says the old key must be deleted at the exchange', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockResolvedValue(withStrategy(strategy()));
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await fillAndSend();

      expect(client.replaceConnectionKey).toHaveBeenCalledWith('conn-1', {
        apiKey: 'a-brand-new-key',
        apiSecret: 'a-brand-new-secret',
      });
      expect(await screen.findByText(KEY_REPLACED_NOTE)).toBeInTheDocument();
      expect(screen.queryByLabelText('מפתח API חדש')).not.toBeInTheDocument();
      // Back on the button that opened it, with the card as it was.
      await waitFor(() => expect(screen.getByRole('button', { name: 'החלפת מפתח' })).toHaveFocus());
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
    });

    it('announces the note through a live region that was already on the page', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockResolvedValue(withStrategy(strategy()));
      renderPage(client);
      await waitForLoaded();
      // The page-wide announcer (`.sr-only`) is a region of its own; this is the card's.
      const regionsBefore = document.querySelectorAll('[aria-live="polite"]:not(.sr-only)');
      expect(regionsBefore).toHaveLength(1);
      expect(regionsBefore[0]).toBeEmptyDOMElement();

      await openForm();
      await fillAndSend();

      await screen.findByText(KEY_REPLACED_NOTE);
      expect(regionsBefore[0]).toBeInTheDocument();
      expect(regionsBefore[0]).toHaveTextContent(KEY_REPLACED_NOTE);
    });

    it('lets the note go when the form is opened again', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockResolvedValue(withStrategy(strategy()));
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await fillAndSend();
      await screen.findByText(KEY_REPLACED_NOTE);
      await openForm();

      expect(screen.queryByText(KEY_REPLACED_NOTE)).not.toBeInTheDocument();
    });

    it('brings back a bot that had lost its connection, once the API says it is usable - and does not turn it on', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), {
          status: 'paused',
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      ]);
      client.replaceConnectionKey.mockResolvedValue(
        withStrategy(strategy(), { status: 'paused', account: sampleConnectionAccount() }),
      );
      renderPage(client);
      await waitForLoaded();
      expect(screen.getByText('אין קישוריות')).toBeInTheDocument();
      expect(screen.getByText(CONNECTIVITY_NOTE)).toBeInTheDocument();

      await openForm();
      await fillAndSend();

      await screen.findByText(KEY_REPLACED_NOTE);
      expect(screen.queryByText('אין קישוריות')).not.toBeInTheDocument();
      expect(screen.queryByText(CONNECTIVITY_NOTE)).not.toBeInTheDocument();
      // Only its owner turns it on.
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false');
      expect(switchOf('BTC 1D')).not.toHaveAttribute('aria-disabled', 'true');
      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('is offered on a bot that looks fine - a leaked key does not make the account look broken', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByRole('button', { name: 'החלפת מפתח' })).toBeInTheDocument();
    });

    it('is still possible for a bot the system disabled, or whose strategy was switched off', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { id: 'conn-1', status: 'disabled' }),
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H', status: 'paused' }), {
          id: 'conn-2',
          botId: 'bot-2',
        }),
      ]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getAllByRole('button', { name: 'החלפת מפתח' })).toHaveLength(2);
    });

    it('shows the account that is connected now when the bot was moved while the key was being checked', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockRejectedValue(
        new ApiError(409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'x'),
      );
      client.getConnection.mockResolvedValue(
        withStrategy(strategy(), {
          account: sampleConnectionAccount({ label: 'חשבון מלשונית אחרת' }),
        }),
      );
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await fillAndSend();

      expect(await screen.findByRole('alert')).toHaveTextContent('השתנה בינתיים');
      // The refusal says to look at what is connected: the card does.
      expect(await screen.findByText('Binance · חשבון מלשונית אחרת')).toBeInTheDocument();
      expect(client.getConnection).toHaveBeenCalledWith('conn-1');
    });

    it('keeps the form open, with the reason and what was typed, when the key is refused', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockRejectedValue(
        new ApiError(422, 'EXCHANGE_ACCOUNT_MISMATCH', 'x'),
      );
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await fillAndSend();

      expect(await screen.findByRole('alert')).toHaveTextContent('שייך לתת-חשבון אחר');
      expect(keyOf()).toHaveValue('a-brand-new-key');
      expect(secretOf()).toHaveValue('a-brand-new-secret');
      expect(screen.queryByText(KEY_REPLACED_NOTE)).not.toBeInTheDocument();
    });

    it('backs out on the cancel button and on Escape, without calling the API, and puts focus back', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await userEvent.type(keyOf(), 'a-brand-new-key');
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'החלפת מפתח' })).toHaveFocus());

      await openForm();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.getByRole('button', { name: 'החלפת מפתח' })).toHaveFocus());

      expect(client.replaceConnectionKey).not.toHaveBeenCalled();
      expect(screen.queryByLabelText('מפתח API חדש')).not.toBeInTheDocument();
    });

    it('opens empty every time: what was typed and cancelled is not kept', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await userEvent.type(keyOf(), 'a-brand-new-key');
      await userEvent.type(secretOf(), 'a-brand-new-secret');
      await userEvent.keyboard('{Escape}');
      await openForm();

      expect(keyOf()).toHaveValue('');
      expect(secretOf()).toHaveValue('');
    });

    it('redirects to /verify-email when replacing reports an unverified email', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await fillAndSend();

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });

    it('acts on its own bot only when there are several', async () => {
      const client = createFakeBotsClient();
      // Both have lost their connection; only the second gets a new key.
      const lost = { account: sampleConnectionAccount({ isUsable: false }) };
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D' }), {
          id: 'conn-1',
          botId: 'bot-1',
          ...lost,
        }),
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), {
          id: 'conn-2',
          botId: 'bot-2',
          ...lost,
        }),
      ]);
      client.replaceConnectionKey.mockResolvedValue(
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), { id: 'conn-2', botId: 'bot-2' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getAllByRole('button', { name: 'החלפת מפתח' })[1]!);
      await fillAndSend();

      expect(client.replaceConnectionKey).toHaveBeenCalledWith('conn-2', expect.any(Object));
      await screen.findByText(KEY_REPLACED_NOTE);
      const [first, second] = screen.getAllByRole('listitem');
      // The second card got the new key: its note, no lost connection.
      expect(within(second!).getByText(KEY_REPLACED_NOTE)).toBeInTheDocument();
      expect(within(second!).queryByText('אין קישוריות')).not.toBeInTheDocument();
      // The first card was never touched: still without a connection, and no note.
      expect(within(first!).getByText('אין קישוריות')).toBeInTheDocument();
      expect(within(first!).queryByText(KEY_REPLACED_NOTE)).not.toBeInTheDocument();
    });
  });

  it('says which bot each rename, replace-key, switch-account and delete button belongs to, as every card has the same four', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D' }), { id: 'conn-1', botId: 'bot-1' }),
      withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), { id: 'conn-2', botId: 'bot-2' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    const renames = screen.getAllByRole('button', { name: 'שינוי שם התת-חשבון' });
    const deletes = screen.getAllByRole('button', { name: 'מחיקה' });
    const replaces = screen.getAllByRole('button', { name: 'החלפת מפתח' });
    const switches = screen.getAllByRole('button', { name: 'החלפת חשבון מסחר' });
    expect(renames.map((b) => b.getAttribute('aria-describedby'))).toHaveLength(2);
    expect(replaces[0]).toHaveAccessibleDescription('BTC 1D');
    expect(replaces[1]).toHaveAccessibleDescription('ETH 4H');
    expect(switches[0]).toHaveAccessibleDescription('BTC 1D');
    expect(switches[1]).toHaveAccessibleDescription('ETH 4H');
    expect(renames[0]).toHaveAccessibleDescription('BTC 1D');
    expect(renames[1]).toHaveAccessibleDescription('ETH 4H');
    expect(deletes[0]).toHaveAccessibleDescription('BTC 1D');
    expect(deletes[1]).toHaveAccessibleDescription('ETH 4H');
  });

  describe('moving a bot to another account', () => {
    it('opens the switch page of that bot, and nothing is sent until the user confirms there', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D' }), { id: 'conn-1', botId: 'bot-1' }),
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), { id: 'conn-2', botId: 'bot-2' }),
      ]);
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getAllByRole('button', { name: 'החלפת חשבון מסחר' })[1]!);

      expect(await screen.findByText('switch page conn-2')).toBeInTheDocument();
      expect(client.checkConnectionAccount).not.toHaveBeenCalled();
      expect(client.switchConnectionAccount).not.toHaveBeenCalled();
    });

    it('is offered for a bot the system disabled, and for one whose strategy was switched off', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { id: 'conn-1', status: 'disabled' }),
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H', status: 'paused' }), {
          id: 'conn-2',
          botId: 'bot-2',
        }),
      ]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getAllByRole('button', { name: 'החלפת חשבון מסחר' })).toHaveLength(2);
    });

    it('is put away, with the other actions, while a form is open in the card', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy())]);
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'החלפת מפתח' }));

      expect(screen.queryByRole('button', { name: 'החלפת חשבון מסחר' })).not.toBeInTheDocument();
    });
  });

  describe('what a screen reader is told, and where the keyboard lands', () => {
    const oneBot = (overrides: Partial<Connection> = {}) => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([withStrategy(strategy(), overrides)]);
      return client;
    };

    it('says the name was saved', async () => {
      const client = oneBot();
      client.renameConnectionAccount.mockResolvedValue(
        withStrategy(strategy(), { account: sampleConnectionAccount({ label: 'שם חדש' }) }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'שינוי שם התת-חשבון' }));
      await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

      await waitFor(() => expect(announcement()).toHaveTextContent('השם נשמר'));
    });

    it('says the bot was switched on', async () => {
      const client = oneBot({ status: 'paused' });
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'active' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      await waitFor(() => expect(announcement()).toHaveTextContent('הבוט הופעל'));
    });

    it('says nothing when switching on is refused: the error speaks for itself', async () => {
      const client = oneBot({ status: 'paused' });
      client.changeConnectionStatus.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(announcement()).toBeEmptyDOMElement();
    });

    it('says the bot was switched off, and puts focus back on the switch that was pressed', async () => {
      const client = oneBot({ status: 'active' });
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'paused' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(screen.getByRole('button', { name: 'כן, לכבות' }));

      await waitFor(() => expect(announcement()).toHaveTextContent('הבוט כובה'));
      await waitFor(() => expect(switchOf('BTC 1D')).toHaveFocus());
    });

    it('puts focus back on the switch when switching off is cancelled', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      await waitFor(() => expect(switchOf('BTC 1D')).toHaveFocus());
    });

    it('reads the warning with the buttons of the switch-off confirmation', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      const warning = `לכבות את הבוט? ${MANAGE_YOURSELF}`;
      expect(screen.getByRole('button', { name: 'ביטול' })).toHaveAccessibleDescription(warning);
      expect(screen.getByRole('button', { name: 'כן, לכבות' })).toHaveAccessibleDescription(
        warning,
      );
    });

    it('reads the warning with the buttons of the delete confirmation', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));

      const warning = `${DELETE_NOTE} ${MANAGE_YOURSELF}`;
      expect(screen.getByRole('button', { name: 'ביטול' })).toHaveAccessibleDescription(warning);
      expect(screen.getByRole('button', { name: 'כן, למחוק' })).toHaveAccessibleDescription(
        warning,
      );
    });

    it('puts focus back on "מחיקה" when a delete is cancelled', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      await waitFor(() => expect(screen.getByRole('button', { name: 'מחיקה' })).toHaveFocus());
    });

    it('says the bot was deleted, and puts focus on the heading: the card that had it is gone', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
      await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

      await waitFor(() => expect(announcement()).toHaveTextContent('הבוט נמחק'));
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 1, name: 'בוטים' })).toHaveFocus(),
      );
    });

    it('keeps focus on the buttons while a delete is being sent, and where it was after a refusal', async () => {
      const client = oneBot();
      client.deleteConnection.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
      await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'כן, למחוק' })).toHaveFocus();
      expect(announcement()).toBeEmptyDOMElement();
    });
  });

  describe('right after starting a bot', () => {
    // The announcer (outside <main>) says the same words aloud: these are about what is on the page.
    const inPage = () => within(screen.getByRole('main'));

    const StateProbe = () => <p data-testid="state">{JSON.stringify(useLocation().state)}</p>;

    const renderAfterStart = (
      client: ReturnType<typeof createFakeBotsClient>,
      state: unknown = { startedConnectionId: 'conn-1' },
    ) =>
      renderApp(
        <>
          <Routes>
            <Route path="/bots" element={<MyBotsPage />} />
          </Routes>
          <StateProbe />
        </>,
        { route: { pathname: '/bots', state }, botsClient: client },
      );

    const oneBot = () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy(), { account: sampleConnectionAccount({ label: 'חשבון בוט BTC' }) }),
      ]);
      return client;
    };

    it('says the bot is connected and what to do next: money goes in at the exchange', async () => {
      renderAfterStart(oneBot());
      await waitForLoaded();

      const note = inPage().getByText(/הבוט חובר לתת-החשבון/);
      expect(note).toHaveTextContent('"חשבון בוט BTC" ב-Binance');
      const next = inPage().getByText(/הצעד הבא/);
      expect(next).toHaveTextContent('העבירו לתת-החשבון, בבורסה, את הדולרים (USDT)');
      expect(next).toHaveTextContent('100% מהיתרה');
      await waitFor(() => expect(announcement()).toHaveTextContent('הצעד הבא'));
    });

    it('names USDT only when the strategy’s pair is quoted in it', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ symbol: 'ETHBTC' }), {
          account: sampleConnectionAccount({ label: 'חשבון בוט ETH' }),
        }),
      ]);
      renderAfterStart(client);
      await waitForLoaded();

      const next = inPage().getByText(/הצעד הבא/);
      expect(next).toHaveTextContent('את הדולרים שתרצו');
      expect(next).not.toHaveTextContent('USDT');
    });

    it('says it once: it is taken out of the history entry, so a reload does not repeat it', async () => {
      renderAfterStart(oneBot());
      await waitForLoaded();

      await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('null'));
      expect(inPage().getByText(/הצעד הבא/)).toBeInTheDocument();
    });

    it('says nothing to a user who just opened the page', async () => {
      renderApp(<MyBotsPage />, { route: '/bots', botsClient: oneBot() });
      await waitForLoaded();

      expect(inPage().queryByText(/הצעד הבא/)).not.toBeInTheDocument();
      expect(announcement()).toBeEmptyDOMElement();
    });

    it('says nothing for a bot that is not among theirs any more', async () => {
      renderAfterStart(oneBot(), { startedConnectionId: 'conn-gone' });
      await waitForLoaded();

      expect(inPage().queryByText(/הצעד הבא/)).not.toBeInTheDocument();
    });

    it.each([
      [{ startedConnectionId: 42 }],
      [{ startedConnectionId: '' }],
      [{}],
      ['conn-1'],
      [null],
    ])('ignores a state that is not the id of a started bot (%j)', async (state) => {
      renderAfterStart(oneBot(), state);
      await waitForLoaded();

      expect(inPage().queryByText(/הצעד הבא/)).not.toBeInTheDocument();
    });

    it('is about the bot that was started, not the others', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D' }), {
          id: 'conn-1',
          botId: 'bot-1',
          account: sampleConnectionAccount({ label: 'ישן' }),
        }),
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), {
          id: 'conn-2',
          botId: 'bot-2',
          account: sampleConnectionAccount({ label: 'חדש' }),
        }),
      ]);
      renderAfterStart(client, { startedConnectionId: 'conn-2' });
      await waitForLoaded();

      const note = inPage().getByText(/הבוט חובר לתת-החשבון/);
      expect(note).toHaveTextContent('"חדש"');
      expect(note).not.toHaveTextContent('ישן');
    });
  });

  it('loads the bots in one request: each carries its own sub-account', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([withStrategy(strategy())]);
    renderPage(client);
    await waitForLoaded();

    expect(client.listConnections).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Binance · חשבון בוט BTC')).toBeInTheDocument();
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
