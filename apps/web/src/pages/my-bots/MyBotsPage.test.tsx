import { screen, waitFor, within } from '@testing-library/react';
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
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { MyBotsPage } from './MyBotsPage.js';

// The dialogs are the shared one (docs/design/trading.md, round 3): jsdom has none, `test/dialogStandIn.ts` stands in for it.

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
const KEY_REPLACED_NOTE = 'המפתח הוחלף. המפתח הישן עדיין תקף בבורסה - מחקו אותו שם.';
const STRATEGY_BACK_NOTE = 'האסטרטגיה חזרה לפעילות. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';
const KEY_BACK_NOTE = 'הבורסה מקבלת את המפתח החדש. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';
const MANAGE_YOURSELF =
  'מעתה האתר לא מבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';

const switchOf = (name: string) => screen.getByRole('switch', { name });
/** One bot's card: a region named by its strategy's name. */
const cardOf = (name: string) => screen.getByRole('region', { name });
const dialogOf = (name: string) => screen.getByRole('alertdialog', { name });

/** The page's one polite live region: what a screen reader is told about a silent change. */
const announcement = () => document.querySelector('.sr-only[aria-live]');

const oneBot = (bot: ConnectionBot | null = strategy(), overrides: Partial<Connection> = {}) => {
  const client = createFakeBotsClient();
  client.listConnections.mockResolvedValue([withStrategy(bot, overrides)]);
  return client;
};

describe('MyBotsPage', () => {
  it('shows a spinner, then a plain card with the sentence and the orange way to the strategies when there are no bots', async () => {
    renderPage();

    expect(screen.getByRole('status')).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'בוטים' })).toBeInTheDocument();
    expect(screen.getByText(/עדיין אין לך בוטים/)).toBeInTheDocument();
    const toStrategies = screen.getByRole('link', { name: 'לאסטרטגיות' });
    expect(toStrategies).toHaveAttribute('href', '/strategies');
    expect(toStrategies.className).toContain('bg-cta');
    expect(document.querySelector('[data-or="peek"]')).toBeNull();
  });

  it('lists a running bot with its strategy name, the pair, the exchange and the sub-account, and an "on" switch named after it', async () => {
    renderPage(oneBot(strategy(), { account: sampleConnectionAccount({ label: 'חשבון ראשי' }) }));
    await waitForLoaded();

    const card = within(cardOf('BTC 1D'));
    expect(card.getByRole('heading', { level: 2, name: 'BTC 1D' })).toBeInTheDocument();
    expect(card.getByText(/Binance · חשבון ראשי/)).toHaveTextContent(
      'BTCUSDT · 1D · Binance · חשבון ראשי',
    );
    expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
    // The state is a flag at the top and a word beside the switch.
    expect(card.getAllByText('פעיל')).toHaveLength(2);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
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

  it('loads the bots in one request, each with its own sub-account', async () => {
    const client = oneBot();
    renderPage(client);
    await waitForLoaded();

    expect(client.listConnections).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Binance · חשבון בוט BTC/)).toBeInTheDocument();
  });

  it('says that something went wrong, by the code, and tries again on a press', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'a detail'));
    client.listConnections.mockResolvedValueOnce([withStrategy(strategy())]);
    renderPage(client);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('משהו השתבש');
    expect(alert).not.toHaveTextContent('a detail');
    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByRole('switch', { name: 'BTC 1D' })).toBeInTheDocument();
  });

  // Decided by the user on 2026-11-22: a page of money has no character, except in the card of its own load error, where nothing of money
  // is beside her (docs/design.md, "The serious zone").
  it('has sad Or only inside the card of its load error, centred: the one place of this page where she may be', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client);

    await screen.findByRole('alert');
    const peeks = document.querySelectorAll('main [data-or="peek"]');
    expect(peeks).toHaveLength(1);
    const card = peeks[0]?.closest('[data-load-error]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card).toHaveClass('mx-auto');
    expect(screen.getByRole('heading', { level: 1, name: 'בוטים' })).toBeVisible();
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when a card action reports an unverified email', async () => {
    const client = oneBot(strategy(), { status: 'paused' });
    client.changeConnectionStatus.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(switchOf('BTC 1D'));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  describe('turning a bot off - a question in the shared dialog', () => {
    it('asks first, names the bot, and says in the serious zone that the sub-account becomes theirs to manage', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
      const dialog = dialogOf('להשבית את הבוט BTC 1D?');
      expect(within(dialog).getByRole('note')).toHaveTextContent(MANAGE_YOURSELF);
      // The safe way out is first and has the focus; the act is the thick outline, never red.
      expect(within(dialog).getByRole('button', { name: 'ביטול' })).toHaveFocus();
      const confirm = within(dialog).getByRole('button', { name: 'השבתת הבוט' });
      expect(confirm.className).not.toContain('bg-danger');
    });

    it('backs out without touching the bot, and the focus goes back to the switch', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(
        within(dialogOf('להשבית את הבוט BTC 1D?')).getByRole('button', { name: 'ביטול' }),
      );

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(switchOf('BTC 1D')).toHaveFocus();
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
    });

    it('turns it off for this person only once confirmed, keeps the warning on the stopped bot, and says so', async () => {
      const client = oneBot();
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'paused' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(
        within(dialogOf('להשבית את הבוט BTC 1D?')).getByRole('button', { name: 'השבתת הבוט' }),
      );

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'paused');
      await waitFor(() => expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false'));
      expect(within(cardOf('BTC 1D')).getByRole('note')).toHaveTextContent(MANAGE_YOURSELF);
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(switchOf('BTC 1D')).toHaveFocus();
      await waitFor(() => expect(announcement()).toHaveTextContent('הבוט כובה'));
    });

    it('is reachable from the keyboard: Space on the switch opens the question, Escape closes it', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      switchOf('BTC 1D').focus();
      await userEvent.keyboard(' ');
      expect(dialogOf('להשבית את הבוט BTC 1D?')).toBeVisible();
      await userEvent.keyboard('{Escape}');

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(switchOf('BTC 1D')).toHaveFocus();
    });

    it('keeps the question open and says why when it failed, and the bot stays on', async () => {
      const client = oneBot();
      client.changeConnectionStatus.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      const dialog = dialogOf('להשבית את הבוט BTC 1D?');
      await userEvent.click(within(dialog).getByRole('button', { name: 'השבתת הבוט' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent('משהו השתבש');
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true');
      await userEvent.click(within(dialog).getByRole('button', { name: 'ביטול' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('turning a bot on', () => {
    it('is immediate - starting a bot needs no warning - and only touches this connection', async () => {
      const client = oneBot(strategy(), { status: 'paused' });
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'active' }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'active');
      await waitFor(() => expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'true'));
      await waitFor(() => expect(announcement()).toHaveTextContent('הבוט הופעל'));
    });

    it('shows why it was refused and leaves the bot off, and says nothing aloud', async () => {
      const client = oneBot(strategy(), { status: 'paused' });
      client.changeConnectionStatus.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(await within(cardOf('BTC 1D')).findByRole('alert')).toHaveTextContent('משהו השתבש');
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false');
      expect(announcement()).toBeEmptyDOMElement();
    });
  });

  describe('a bot whose strategy an admin switched off', () => {
    it.each(['paused', 'retired'] as const)(
      'says so when it is %s: the flag, the reason, the warning in the serious zone; the switch is held and described by the reason',
      async (status) => {
        renderPage(oneBot(strategy({ status }), { status: 'paused' }));
        await waitForLoaded();

        const card = within(cardOf('BTC 1D'));
        expect(card.getByText('האסטרטגיה הושבתה')).toBeInTheDocument();
        expect(card.getByText(STRATEGY_OFF_NOTE)).toBeInTheDocument();
        expect(card.getByRole('note')).toHaveTextContent(MANAGE_YOURSELF);
        const held = switchOf('BTC 1D');
        expect(held).toHaveAttribute('aria-disabled', 'true');
        expect(held).not.toBeDisabled();
        expect(held).toHaveAccessibleDescription(STRATEGY_OFF_NOTE);
      },
    );

    it('does not turn the bot on when the switch is pressed, and does not ask', async () => {
      const client = oneBot(strategy({ status: 'paused' }), { status: 'paused' });
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it.each(['active', 'paused'] as const)(
      'shows a bot stored as %s as not running, never "פעיל", because nothing trades on a dead strategy',
      async (status) => {
        renderPage(oneBot(strategy({ status: 'retired' }), { status }));
        await waitForLoaded();

        expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false');
        expect(within(cardOf('BTC 1D')).queryByText('פעיל')).not.toBeInTheDocument();
      },
    );

    it('falls back to a generic name when the strategy is gone altogether, and does not send anyone to the strategy’s page, which is gone', async () => {
      renderPage(oneBot(null));
      await waitForLoaded();

      expect(screen.getByRole('switch', { name: 'אסטרטגיה שהוסרה' })).toBeInTheDocument();
      // The name leads to the BOT's own page, which stays; never to /strategies/..., which is not there any more.
      expect(screen.getByRole('link', { name: 'אסטרטגיה שהוסרה' })).toHaveAttribute(
        'href',
        '/bots/conn-1',
      );
    });

    it('says nothing about a strategy that is active', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      expect(screen.queryByText(STRATEGY_OFF_NOTE)).not.toBeInTheDocument();
    });
  });

  describe('a strategy that came back', () => {
    const cameBack = { status: 'paused', pauseReason: 'strategy_deactivated' } as const;

    it('tells the person that their bot stayed off and that only they can turn it on, and lets them', async () => {
      const client = oneBot(strategy(), cameBack);
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'active' }),
      );
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText(STRATEGY_BACK_NOTE)).toBeInTheDocument();
      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'active');
    });

    it('says nothing about a strategy coming back to a person who paused their own bot', async () => {
      renderPage(oneBot(strategy(), { status: 'paused' }));
      await waitForLoaded();

      expect(screen.queryByText(STRATEGY_BACK_NOTE)).not.toBeInTheDocument();
    });
  });

  describe('a bot the system stopped for its key', () => {
    const stopped = { status: 'paused', pauseReason: 'key_rejected' } as const;

    it('says that the new key is fine and that the bot stays off, once the exchange accepts the key again - and lets its owner turn it on', async () => {
      const client = oneBot(strategy(), stopped);
      client.changeConnectionStatus.mockResolvedValue(
        withStrategy(strategy(), { status: 'active' }),
      );
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText(KEY_BACK_NOTE)).toBeInTheDocument();
      expect(screen.queryByText(STRATEGY_BACK_NOTE)).not.toBeInTheDocument();
      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).toHaveBeenCalledWith('conn-1', 'active');
    });

    it('says the words of a lost link, not the good news, while the exchange still does not accept the key', async () => {
      renderPage(
        oneBot(strategy(), {
          ...stopped,
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      );
      await waitForLoaded();

      expect(screen.getByText(CONNECTIVITY_NOTE)).toBeInTheDocument();
      expect(screen.queryByText(KEY_BACK_NOTE)).not.toBeInTheDocument();
    });

    it('says nothing of a key to a person who paused their own bot', async () => {
      renderPage(oneBot(strategy(), { status: 'paused' }));
      await waitForLoaded();

      expect(screen.queryByText(KEY_BACK_NOTE)).not.toBeInTheDocument();
    });
  });

  describe('a bot the site cannot reach', () => {
    const lost = { account: sampleConnectionAccount({ isUsable: false }) };

    it('says so - the flag, the reason and the warning - shows it as not running and holds the switch, whatever was stored', async () => {
      renderPage(oneBot(strategy(), lost));
      await waitForLoaded();

      const card = within(cardOf('BTC 1D'));
      expect(card.getByText('אין קישוריות')).toBeInTheDocument();
      expect(card.getByText(CONNECTIVITY_NOTE)).toBeInTheDocument();
      expect(card.getByRole('note')).toHaveTextContent(MANAGE_YOURSELF);
      const held = switchOf('BTC 1D');
      expect(held).toHaveAttribute('aria-checked', 'false');
      expect(held).toHaveAttribute('aria-disabled', 'true');
      expect(held).toHaveAccessibleDescription(CONNECTIVITY_NOTE);
    });

    it('will not turn a paused bot on', async () => {
      const client = oneBot(strategy(), { ...lost, status: 'paused' });
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));

      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('says nothing about the connection for a bot the system disabled: that has its own state', async () => {
      renderPage(
        oneBot(strategy(), {
          status: 'disabled',
          disabledReason: 'המפתח בוטל',
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      );
      await waitForLoaded();

      expect(screen.queryByText(CONNECTIVITY_NOTE)).not.toBeInTheDocument();
      expect(within(cardOf('BTC 1D')).getByText('מושבת')).toBeInTheDocument();
    });
  });

  it('shows a bot the system disabled with its reason, the warning and no switch, but it can still be deleted', async () => {
    renderPage(oneBot(strategy(), { status: 'disabled', disabledReason: 'המפתח בוטל' }));
    await waitForLoaded();

    const card = within(cardOf('BTC 1D'));
    expect(card.getByText('המפתח בוטל')).toBeInTheDocument();
    expect(card.getByRole('note')).toHaveTextContent(MANAGE_YOURSELF);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(card.getByRole('button', { name: 'מחיקה' })).toBeInTheDocument();
  });

  describe('deleting a bot - a question in the shared dialog', () => {
    it('names the bot, says that the key goes with it and that positions are theirs, and the red button is for this only', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));

      expect(client.deleteConnection).not.toHaveBeenCalled();
      const dialog = dialogOf('למחוק את הבוט BTC 1D?');
      expect(dialog).toHaveTextContent('תת-החשבון והמפתח שלו יימחקו מהאתר');
      expect(dialog).toHaveTextContent('מומלץ למחוק את המפתח גם בבורסה');
      expect(within(dialog).getByRole('note')).toHaveTextContent(MANAGE_YOURSELF);
      expect(within(dialog).getByRole('button', { name: 'ביטול' })).toHaveFocus();
      expect(within(dialog).getByRole('button', { name: 'מחיקת הבוט' }).className).toContain(
        'bg-danger',
      );
    });

    it('puts the focus back on "מחיקה" when it is cancelled', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
      await userEvent.click(
        within(dialogOf('למחוק את הבוט BTC 1D?')).getByRole('button', { name: 'ביטול' }),
      );

      expect(client.deleteConnection).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'מחיקה' })).toHaveFocus();
    });

    it('deletes the bot when confirmed, says so, and puts the focus on the heading: the card that had it is gone', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
      await userEvent.click(
        within(dialogOf('למחוק את הבוט BTC 1D?')).getByRole('button', { name: 'מחיקת הבוט' }),
      );

      expect(client.deleteConnection).toHaveBeenCalledWith('conn-1');
      await waitFor(() => expect(screen.queryByRole('switch')).not.toBeInTheDocument());
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 1, name: 'בוטים' })).toHaveFocus(),
      );
      await waitFor(() => expect(announcement()).toHaveTextContent('הבוט נמחק'));
      // The last bot is gone: the card with the way to the strategies takes its place.
      expect(screen.getByText(/עדיין אין לך בוטים/)).toBeInTheDocument();
    });

    it('keeps the question open and says why when it was refused, and the bot stays', async () => {
      const client = oneBot();
      client.deleteConnection.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
      const dialog = dialogOf('למחוק את הבוט BTC 1D?');
      await userEvent.click(within(dialog).getByRole('button', { name: 'מחיקת הבוט' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent('משהו השתבש');
      expect(switchOf('BTC 1D')).toBeInTheDocument();
    });

    it('holds the switch while the question is open', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));

      expect(switchOf('BTC 1D')).toHaveAttribute('aria-disabled', 'true');
    });

    it('acts on its own bot only when there are several', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D' }), { id: 'conn-1', botId: 'bot-1' }),
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), { id: 'conn-2', botId: 'bot-2' }),
      ]);
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(within(cardOf('ETH 4H')).getByRole('button', { name: 'מחיקה' }));
      await userEvent.click(
        within(dialogOf('למחוק את הבוט ETH 4H?')).getByRole('button', { name: 'מחיקת הבוט' }),
      );

      expect(client.deleteConnection).toHaveBeenCalledWith('conn-2');
      await waitFor(() => expect(screen.queryByRole('region', { name: 'ETH 4H' })).toBeNull());
      expect(switchOf('BTC 1D')).toBeInTheDocument();
    });
  });

  describe('replacing the key - a form inside the card, not a dialog', () => {
    const keyOf = () => screen.getByLabelText('מפתח API חדש');
    const secretOf = () => screen.getByLabelText('סוד API חדש');
    const openForm = () => userEvent.click(screen.getByRole('button', { name: 'החלפת מפתח' }));
    const fillAndSend = async () => {
      await userEvent.type(keyOf(), 'a-brand-new-key');
      await userEvent.type(secretOf(), 'a-brand-new-secret');
      await userEvent.click(
        within(screen.getByRole('form', { name: /החלפת מפתח/ })).getByRole('button', {
          name: 'החלפת מפתח',
        }),
      );
    };

    it('opens a grey area for the key and the secret, focused, and sends nothing until submitted', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();

      expect(keyOf()).toHaveFocus();
      expect(secretOf()).toHaveAttribute('type', 'password');
      expect(client.replaceConnectionKey).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(
        screen.getByRole('form', { name: /החלפת מפתח לתת-החשבון "חשבון בוט BTC"/ }),
      ).toBeInTheDocument();
    });

    it('keeps the card to one form at a time: the other actions step aside, and the switch is held, with the reason said', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();

      expect(screen.queryByRole('button', { name: 'מחיקה' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'החלפת חשבון מסחר' })).not.toBeInTheDocument();
      await userEvent.click(switchOf('BTC 1D'));
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-disabled', 'true');
      expect(switchOf('BTC 1D')).toHaveAccessibleDescription('המתג נעול עד שתסגרו את הטופס.');
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it('sends the key, closes the form, puts the focus back, and says that the old key must be deleted at the exchange', async () => {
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
      await waitFor(() =>
        expect(screen.queryByRole('form', { name: /החלפת מפתח/ })).not.toBeInTheDocument(),
      );
      expect(screen.getByText(KEY_REPLACED_NOTE)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'החלפת מפתח' })).toHaveFocus();
    });

    it('announces the note through a live region that was already on the page, and lets it go when the form is opened again', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockResolvedValue(withStrategy(strategy()));
      renderPage(client);
      await waitForLoaded();
      const live = within(cardOf('BTC 1D'))
        .getByRole('switch', { name: 'BTC 1D' })
        .closest('section')
        ?.querySelector('[aria-live="polite"]');
      expect(live).not.toBeNull();

      await openForm();
      await fillAndSend();
      await waitFor(() => expect(live).toHaveTextContent(KEY_REPLACED_NOTE));

      await openForm();
      expect(live).toBeEmptyDOMElement();
    });

    it('keeps the form open, with the reason and what was typed, when the key is refused', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockRejectedValue(
        new ApiError(422, 'WITHDRAWAL_PERMISSION_DETECTED', 'x'),
      );
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await fillAndSend();

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(keyOf()).toHaveValue('a-brand-new-key');
      expect(client.replaceConnectionKey).toHaveBeenCalledTimes(1);
    });

    it('names every missing field and calls nothing for an empty form', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await userEvent.click(
        within(screen.getByRole('form', { name: /החלפת מפתח/ })).getByRole('button', {
          name: 'החלפת מפתח',
        }),
      );

      expect(client.replaceConnectionKey).not.toHaveBeenCalled();
      expect(keyOf()).toHaveAccessibleDescription(expect.stringContaining('נא להזין מפתח API'));
      expect(keyOf()).toHaveFocus();
    });

    it('backs out on the cancel button and on Escape, without calling the API, and puts the focus back', async () => {
      const client = oneBot();
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      expect(screen.queryByRole('form', { name: /החלפת מפתח/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'החלפת מפתח' })).toHaveFocus();

      await openForm();
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('form', { name: /החלפת מפתח/ })).not.toBeInTheDocument();
      expect(client.replaceConnectionKey).not.toHaveBeenCalled();
    });

    it('opens empty every time: what was typed and cancelled is not kept', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      await openForm();
      await userEvent.type(keyOf(), 'typed-and-cancelled');
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      await openForm();

      expect(keyOf()).toHaveValue('');
    });

    it('is still possible for a bot the system disabled, or whose strategy was switched off', async () => {
      renderPage(oneBot(strategy({ status: 'paused' }), { status: 'paused' }));
      await waitForLoaded();

      await openForm();

      expect(keyOf()).toBeInTheDocument();
    });

    it('shows the account that is connected now when the bot was moved while the key was being checked', async () => {
      const client = oneBot();
      client.replaceConnectionKey.mockRejectedValue(
        new ApiError(409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'x'),
      );
      client.getConnection.mockResolvedValue(
        withStrategy(strategy(), { account: sampleConnectionAccount({ label: 'חשבון אחר' }) }),
      );
      renderPage(client);
      await waitForLoaded();

      await openForm();
      await fillAndSend();

      expect(await screen.findByText(/Binance · חשבון אחר/)).toBeInTheDocument();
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
  });

  it('says which bot each replace-key, switch-account and delete action belongs to, as every card has the same three', async () => {
    const client = createFakeBotsClient();
    client.listConnections.mockResolvedValue([
      withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D' }), { id: 'conn-1', botId: 'bot-1' }),
      withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), { id: 'conn-2', botId: 'bot-2' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    for (const name of ['החלפת מפתח', 'החלפת חשבון מסחר', 'מחיקה']) {
      const [first, second] = screen.getAllByRole(name === 'החלפת חשבון מסחר' ? 'link' : 'button', {
        name,
      });
      expect(first).toHaveAccessibleDescription('BTC 1D');
      expect(second).toHaveAccessibleDescription('ETH 4H');
    }
    // The rename of the sub-account was removed (the user's decision, 2026-10-27).
    expect(screen.queryByRole('button', { name: 'שינוי שם התת-חשבון' })).not.toBeInTheDocument();
  });

  it('opens the switch page of that bot, and nothing is sent until the person confirms there', async () => {
    const client = oneBot();
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('link', { name: 'החלפת חשבון מסחר' }));

    expect(await screen.findByText('switch page conn-1')).toBeInTheDocument();
    expect(client.switchConnectionAccount).not.toHaveBeenCalled();
  });

  describe('after a bot was started', () => {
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

    const started = () =>
      oneBot(strategy(), { account: sampleConnectionAccount({ label: 'חשבון בוט BTC' }) });

    it('says the bot is connected and what to do next: money goes in at the exchange', async () => {
      renderAfterStart(started());
      await waitForLoaded();

      const note = inPage().getByText(/הבוט חובר לתת-החשבון/);
      expect(note).toHaveTextContent('"חשבון בוט BTC" ב-Binance');
      const next = inPage().getByText(/הצעד הבא/);
      expect(next).toHaveTextContent('העבירו לתת-החשבון, בבורסה, את הדולרים (USDT)');
      expect(next).toHaveTextContent('100% מהיתרה');
      await waitFor(() => expect(announcement()).toHaveTextContent('הצעד הבא'));
    });

    it('names USDT only when the strategy’s pair is quoted in it', async () => {
      renderAfterStart(oneBot(strategy({ symbol: 'ETHBTC' })));
      await waitForLoaded();

      const next = inPage().getByText(/הצעד הבא/);
      expect(next).toHaveTextContent('את הדולרים שתרצו');
      expect(next).not.toHaveTextContent('USDT');
    });

    it('says it once: it is taken out of the history entry, so a reload does not repeat it', async () => {
      renderAfterStart(started());
      await waitForLoaded();

      await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('null'));
      expect(inPage().getByText(/הצעד הבא/)).toBeInTheDocument();
    });

    it('says nothing to a person who just opened the page', async () => {
      renderApp(<MyBotsPage />, { route: '/bots', botsClient: started() });
      await waitForLoaded();

      expect(inPage().queryByText(/הצעד הבא/)).not.toBeInTheDocument();
      expect(announcement()).toBeEmptyDOMElement();
    });

    it('says nothing for a bot that is not among theirs any more', async () => {
      renderAfterStart(started(), { startedConnectionId: 'conn-gone' });
      await waitForLoaded();

      expect(inPage().queryByText(/הצעד הבא/)).not.toBeInTheDocument();
    });

    it.each([{ startedConnectionId: 42 }, { startedConnectionId: '' }, {}, 'conn-1', null])(
      'ignores a state that is not the id of a started bot (%j)',
      async (state) => {
        renderAfterStart(started(), state);
        await waitForLoaded();

        expect(inPage().queryByText(/הצעד הבא/)).not.toBeInTheDocument();
      },
    );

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

  describe('a question opens clean, and the money paths keep their guarantees', () => {
    it('does not read an error of another try as the answer to the question that opens next: a refused switch-on is not the delete error', async () => {
      const client = oneBot(strategy(), { status: 'paused' });
      client.changeConnectionStatus.mockRejectedValue(
        new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x'),
      );
      renderPage(client);
      await waitForLoaded();
      await userEvent.click(switchOf('BTC 1D'));
      expect(await within(cardOf('BTC 1D')).findByRole('alert')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));

      const dialog = dialogOf('למחוק את הבוט BTC 1D?');
      expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('brings back a bot that had lost its connection once the API says it is usable - and does not turn it on', async () => {
      const client = oneBot(strategy(), {
        status: 'paused',
        account: sampleConnectionAccount({ isUsable: false }),
      });
      client.replaceConnectionKey.mockResolvedValue(
        withStrategy(strategy(), {
          status: 'paused',
          account: sampleConnectionAccount({ isUsable: true }),
        }),
      );
      renderPage(client);
      await waitForLoaded();
      expect(within(cardOf('BTC 1D')).getByText('אין קישוריות')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'החלפת מפתח' }));
      await userEvent.type(screen.getByLabelText('מפתח API חדש'), 'a-brand-new-key');
      await userEvent.type(screen.getByLabelText('סוד API חדש'), 'a-brand-new-secret');
      await userEvent.click(
        within(screen.getByRole('form', { name: /החלפת מפתח/ })).getByRole('button', {
          name: 'החלפת מפתח',
        }),
      );

      await waitFor(() =>
        expect(within(cardOf('BTC 1D')).queryByText('אין קישוריות')).not.toBeInTheDocument(),
      );
      expect(screen.queryByText(CONNECTIVITY_NOTE)).not.toBeInTheDocument();
      expect(switchOf('BTC 1D')).toHaveAttribute('aria-checked', 'false');
      expect(switchOf('BTC 1D')).not.toHaveAttribute('aria-disabled', 'true');
      expect(client.changeConnectionStatus).not.toHaveBeenCalled();
    });

    it.each([
      ['a bot the system disabled', strategy(), { status: 'disabled' as const }],
      [
        'a bot whose strategy was switched off',
        strategy({ status: 'paused' }),
        { status: 'paused' as const },
      ],
    ])('still offers moving to another account for %s', async (_name, bot, overrides) => {
      renderPage(oneBot(bot, overrides));
      await waitForLoaded();

      expect(screen.getByRole('link', { name: 'החלפת חשבון מסחר' })).toHaveAttribute(
        'href',
        '/bots/conn-1/switch-account',
      );
    });

    it('keeps the focus inside the question while a delete is sent, and after a refusal', async () => {
      const client = oneBot();
      let refuse!: (error: unknown) => void;
      client.deleteConnection.mockReturnValue(
        new Promise((_resolve, reject) => {
          refuse = reject;
        }),
      );
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
      const dialog = dialogOf('למחוק את הבוט BTC 1D?');
      const confirm = within(dialog).getByRole('button', { name: 'מחיקת הבוט' });
      await userEvent.click(confirm);
      expect(confirm).toHaveAttribute('aria-disabled', 'true');
      expect(within(dialog).getByRole('button', { name: 'ביטול' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      refuse(new ApiError(500, 'INTERNAL_ERROR', 'x'));

      expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
      expect(confirm).not.toHaveAttribute('aria-disabled', 'true');
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    it('does not open the delete question while a request of the card is in flight', async () => {
      const client = oneBot(strategy(), { status: 'paused' });
      client.changeConnectionStatus.mockReturnValue(new Promise(() => undefined));
      renderPage(client);
      await waitForLoaded();

      await userEvent.click(switchOf('BTC 1D'));
      await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));

      expect(screen.getByRole('button', { name: 'מחיקה' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  describe('the new look (docs/design/trading.md, round 3)', () => {
    const filledOnes = () =>
      [...document.querySelectorAll<HTMLElement>('main button, main a')].filter(
        (element) =>
          /\bbg-(cta|danger)\b/.test(element.className) &&
          element.closest('dialog:not([open])') === null,
      );

    it('has no filled button and no character on a page of bots: a page of money', async () => {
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

      expect(filledOnes()).toEqual([]);
      expect(document.querySelector('[data-or="peek"]')).toBeNull();
    });

    it('has no banner over the cards: every card says what stops its own bot', async () => {
      const client = createFakeBotsClient();
      client.listConnections.mockResolvedValue([
        withStrategy(strategy({ id: 'bot-1', name: 'BTC 1D', status: 'paused' }), {
          id: 'conn-1',
          botId: 'bot-1',
          status: 'paused',
        }),
        withStrategy(strategy({ id: 'bot-2', name: 'ETH 4H' }), {
          id: 'conn-2',
          botId: 'bot-2',
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      ]);
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText(STRATEGY_OFF_NOTE)).toBeInTheDocument();
      expect(screen.getByText(CONNECTIVITY_NOTE)).toBeInTheDocument();
      expect(screen.queryByText(/אסטרטגיה אחת או יותר הושבתו/)).not.toBeInTheDocument();
      expect(screen.queryByText(/לא מצליח להתחבר לתת-חשבון אחד או יותר/)).not.toBeInTheDocument();
    });

    it('draws the three text actions in words, the delete one in the danger colour, none of them filled', async () => {
      renderPage(oneBot());
      await waitForLoaded();

      for (const name of ['החלפת מפתח', 'מחיקה']) {
        expect(screen.getByRole('button', { name }).className).not.toContain('border-');
      }
      expect(screen.getByRole('button', { name: 'מחיקה' }).className).toContain('text-danger-text');
    });
  });
});
