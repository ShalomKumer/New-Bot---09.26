import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import {
  createFakeBotsClient,
  sampleCatalogBot,
  sampleConnection,
  sampleGuide,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StartTradingPage } from './StartTradingPage.js';

const START = '/strategies/bot-1/start?exchange=binance';

const Where = () => {
  const { search } = useLocation();
  return <p data-testid="where">{search}</p>;
};

/** A strategy on Binance with no guide (the mode leads straight to the key), the real market open or not, a person with two-factor on or off. */
const open = ({
  realMoney = ['binance'],
  twoFactor = true,
  readFails = false,
}: {
  realMoney?: ('binance' | 'bybit')[];
  twoFactor?: boolean;
  readFails?: boolean;
} = {}) => {
  const bots = createFakeBotsClient();
  bots.getBot.mockResolvedValue(
    sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D', supportedExchanges: ['binance'] }),
  );
  bots.listConnections.mockResolvedValue([]);
  bots.getGuide.mockResolvedValue(sampleGuide({ version: 0, steps: [] }));
  if (readFails) bots.realMoneyExchanges.mockRejectedValue(new Error('boom'));
  else bots.realMoneyExchanges.mockResolvedValue(realMoney);

  const auth = createFakeAuthClient();
  auth.me.mockResolvedValue(sampleUser({ emailVerified: true, twoFactorEnabled: twoFactor }));

  renderApp(
    <Routes>
      <Route
        path="/strategies/:id/start"
        element={
          <>
            <StartTradingPage />
            <Where />
          </>
        }
      />
      <Route path="/bots" element={<p>my bots page</p>} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route: START, botsClient: bots, client: auth },
  );
  return bots;
};

const MANUAL = /^מסחר ידני/;
const PLAY = /^רשת ניסיון/;
const REAL = /^כסף אמיתי/;
const NEXT = () => screen.getByRole('button', { name: 'הבא' });

describe('StartTradingPage - which money (the real exchange is open to every person)', () => {
  it('asks nothing about money where the real market is not open: the bot is on play money and the step is as it always was', async () => {
    const bots = open({ realMoney: [] });

    await screen.findByRole('radio', { name: MANUAL });
    expect(screen.queryByRole('group', { name: 'באיזה כסף הבוט יסחר?' })).not.toBeInTheDocument();
    // The step reads as it always did: "it can be changed at any time" is about the mode, and nothing near it is about money that cannot change.
    expect(screen.getByText(/אפשר לשנות אותה בכל עת מעמוד הבוט/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: MANUAL }));
    await userEvent.click(NEXT());

    await screen.findByLabelText('מפתח API');
    expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    expect(bots.realMoneyExchanges).toHaveBeenCalledTimes(1);
  });

  it('treats a status that cannot be read as closed, never as open', async () => {
    open({ readFails: true });

    await screen.findByRole('radio', { name: MANUAL });
    expect(screen.queryByRole('group', { name: 'באיזה כסף הבוט יסחר?' })).not.toBeInTheDocument();
  });

  it('asks which money when the real market is open: two cards, play money first, and nothing chosen', async () => {
    open();

    const group = await screen.findByRole('group', { name: 'באיזה כסף הבוט יסחר?' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios.some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
    expect(radios[0]).toHaveAccessibleName('רשת ניסיון, כסף לא אמיתי');
    expect(radios[1]).toHaveAccessibleName('כסף אמיתי');
    expect(radios[1]).toHaveAccessibleDescription(/אפשר להפסיד כסף/);
    // Money and risk: no character on the step.
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    // The sentence of the mode tells the mode apart from the money: the mode can be changed at any time, the money cannot.
    expect(screen.getByText(/בניגוד לסוג הכסף אפשר לשנות אותו בכל עת/)).toBeInTheDocument();
    expect(
      screen.queryByText(/זו החלטה על כסף, ולכן אין ברירת מחדל. אפשר לשנות אותה/),
    ).not.toBeInTheDocument();
  });

  it('refuses "הבא" with the money not chosen, even when the mode is: the error is under the money, and the focus is on its first card', async () => {
    open();
    await userEvent.click(await screen.findByRole('radio', { name: MANUAL }));

    await userEvent.click(NEXT());

    const first = screen.getAllByRole('radio')[0]!;
    expect(first).toHaveAccessibleName('רשת ניסיון, כסף לא אמיתי');
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute('aria-invalid', 'true');
    expect(first).toHaveAccessibleDescription(/^יש לבחור באיזה כסף הבוט יסחר/);
    expect(screen.getByRole('heading', { level: 2, name: 'מצב המסחר' })).toBeInTheDocument();
    expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
  });

  it('keeps the choice out of the address: a refresh or a shared link at the key lands back on the step', async () => {
    open();
    await userEvent.click(await screen.findByRole('radio', { name: REAL }));
    await userEvent.click(screen.getByRole('radio', { name: MANUAL }));

    expect(screen.getByTestId('where').textContent).not.toMatch(/network|mainnet|testnet/);
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('?exchange=binance&step=mode'),
    );
  });

  describe('on play money, with the real market open', () => {
    it('starts as it always did: no password, no code, and a request that names no network', async () => {
      const bots = open();
      bots.createConnection.mockResolvedValue(sampleConnection());
      await userEvent.click(await screen.findByRole('radio', { name: PLAY }));
      await userEvent.click(screen.getByRole('radio', { name: MANUAL }));
      await userEvent.click(NEXT());

      await userEvent.type(await screen.findByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
      await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'sub-1');
      await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
      await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
      await userEvent.click(screen.getByRole('checkbox'));
      expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      await screen.findByText('my bots page');
      expect(bots.createConnection.mock.calls[0]?.[0]).not.toHaveProperty('network');
    });
  });

  describe('on real money', () => {
    const toKey = async () => {
      await userEvent.click(await screen.findByRole('radio', { name: REAL }));
      await userEvent.click(screen.getByRole('radio', { name: MANUAL }));
      await userEvent.click(NEXT());
    };

    it('says what the key must be before asking for it, with the proof fields under the key', async () => {
      open();

      await toKey();

      await screen.findByLabelText('מפתח API');
      expect(screen.getByText(/זה חיבור בכסף אמיתי/)).toBeInTheDocument();
      expect(screen.getByText(/הרשאת מסחר בשוק הספוט בלבד/)).toBeInTheDocument();
      expect(screen.getByLabelText('סיסמה נוכחית')).toBeInTheDocument();
      expect(screen.getByLabelText('קוד אימות')).toBeInTheDocument();
    });

    it('starts the bot on the real exchange with the password and the code in the request', async () => {
      const bots = open();
      bots.createConnection.mockResolvedValue(sampleConnection());
      await toKey();

      await userEvent.type(await screen.findByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
      await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'sub-1');
      await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
      await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
      await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), 'correct horse battery staple');
      await userEvent.type(screen.getByLabelText('קוד אימות'), '123456');
      await userEvent.click(screen.getByRole('checkbox'));
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      await screen.findByText('my bots page');
      expect(bots.createConnection).toHaveBeenCalledWith(
        expect.objectContaining({
          network: 'mainnet',
          mode: 'manual',
          currentPassword: 'correct horse battery staple',
          twoFactorCode: '123456',
        }),
      );
    });

    it('shows the way to two-factor instead of a form that cannot work when the account has none', async () => {
      open({ twoFactor: false });

      await toKey();

      expect(await screen.findByText(/צריך להפעיל אימות דו-שלבי בחשבון/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'להפעלת אימות דו-שלבי' })).toHaveAttribute(
        'href',
        '/account?tab=security',
      );
      expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
    });
  });
});
