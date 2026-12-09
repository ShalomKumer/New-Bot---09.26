import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import {
  createFakeBotsClient,
  sampleConnection,
  sampleConnectionAccount,
} from '../../test/fakeBotsClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { SwitchAccountPage } from './SwitchAccountPage.js';
import { MyBotsPage } from './MyBotsPage.js';
import { BotPage } from '../bot/BotPage.js';

// The dialogs are the shared one: jsdom has none, `test/dialogStandIn.ts` stands in for it.

const PASSWORD = 'correct horse battery staple';

const real = (id = 'conn-1') =>
  sampleConnection({
    id,
    mode: 'manual',
    account: sampleConnectionAccount({ network: 'mainnet', label: 'חשבון אמיתי' }),
  });
const play = (id = 'conn-2') =>
  sampleConnection({
    id,
    mode: 'manual',
    account: sampleConnectionAccount({ network: 'testnet', label: 'חשבון משחק' }),
  });

const renderBots = (connections: ReturnType<typeof real>[]) => {
  const client = createFakeBotsClient();
  client.listConnections.mockResolvedValue(connections);
  renderApp(
    <Routes>
      <Route path="/bots" element={<MyBotsPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/bots', botsClient: client },
  );
  return client;
};

describe('a bot of the real exchange - the list', () => {
  it('wears the sign "כסף אמיתי", and a bot on play money wears none', async () => {
    renderBots([
      sampleConnection({
        id: 'a',
        mode: 'manual',
        bot: {
          id: 'bot-a',
          name: 'אמיתי',
          symbol: 'BTCUSDT',
          timeframe: '1D',
          status: 'active',
          supportedExchanges: ['binance'],
        },
        account: sampleConnectionAccount({ network: 'mainnet' }),
      }),
      sampleConnection({
        id: 'b',
        mode: 'manual',
        bot: {
          id: 'bot-b',
          name: 'משחק',
          symbol: 'ETHUSDT',
          timeframe: '1D',
          status: 'active',
          supportedExchanges: ['binance'],
        },
        account: sampleConnectionAccount({ network: 'testnet' }),
      }),
    ]);
    await waitForLoaded();

    expect(
      within(screen.getByRole('region', { name: 'אמיתי' })).getByText('כסף אמיתי'),
    ).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'משחק' })).queryByText('כסף אמיתי'),
    ).toBeNull();
  });

  describe('replacing its key', () => {
    const open = async (client: ReturnType<typeof renderBots>) => {
      await waitForLoaded();
      await userEvent.click(screen.getByRole('button', { name: 'החלפת מפתח' }));
      await userEvent.type(screen.getByLabelText('מפתח API חדש'), 'a-brand-new-key');
      await userEvent.type(screen.getByLabelText('סוד API חדש'), 'a-brand-new-secret');
      return client;
    };
    const submit = () =>
      userEvent.click(
        within(screen.getByRole('form', { name: /החלפת מפתח/ })).getByRole('button', {
          name: 'החלפת מפתח',
        }),
      );

    it('asks for the password and the code, and sends them with the key', async () => {
      const client = renderBots([real()]);
      client.replaceConnectionKey.mockResolvedValue(real());
      await open(client);

      await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), PASSWORD);
      await userEvent.type(screen.getByLabelText('קוד אימות'), '123 456');
      await submit();

      await waitFor(() => expect(client.replaceConnectionKey).toHaveBeenCalledTimes(1));
      expect(client.replaceConnectionKey).toHaveBeenCalledWith('conn-1', {
        apiKey: 'a-brand-new-key',
        apiSecret: 'a-brand-new-secret',
        currentPassword: PASSWORD,
        twoFactorCode: '123456',
      });
    });

    it('does not send the key without them, and says what is missing under the fields', async () => {
      const client = renderBots([real()]);
      await open(client);

      await submit();

      expect(client.replaceConnectionKey).not.toHaveBeenCalled();
      expect(screen.getByLabelText('סיסמה נוכחית')).toHaveFocus();
      expect(screen.getByLabelText('סיסמה נוכחית')).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText('קוד אימות')).toHaveAttribute('aria-invalid', 'true');
    });

    it('says a wrong password under the password and drops both from memory', async () => {
      const client = renderBots([real()]);
      client.replaceConnectionKey.mockRejectedValue(new ApiError(401, 'INCORRECT_PASSWORD', 'x'));
      await open(client);

      await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), PASSWORD);
      await userEvent.type(screen.getByLabelText('קוד אימות'), '123456');
      await submit();

      await waitFor(() =>
        expect(screen.getByLabelText('סיסמה נוכחית')).toHaveAttribute('aria-invalid', 'true'),
      );
      expect(screen.getByLabelText('סיסמה נוכחית')).toHaveValue('');
      expect(screen.getByLabelText('קוד אימות')).toHaveValue('');
      expect(screen.getByLabelText('מפתח API חדש')).toHaveValue('a-brand-new-key');
    });

    it('asks nothing of the kind on a bot of play money, and sends only the key', async () => {
      const client = renderBots([play()]);
      client.replaceConnectionKey.mockResolvedValue(play());
      await open(client);

      expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
      await submit();

      await waitFor(() => expect(client.replaceConnectionKey).toHaveBeenCalledTimes(1));
      expect(client.replaceConnectionKey).toHaveBeenCalledWith('conn-2', {
        apiKey: 'a-brand-new-key',
        apiSecret: 'a-brand-new-secret',
      });
    });
  });

  it('says the refusal in words when turning the bot on is refused because the real exchange is closed', async () => {
    const client = renderBots([{ ...real(), status: 'paused' }]);
    client.changeConnectionStatus.mockRejectedValue(
      new ApiError(403, 'REAL_MONEY_NOT_ALLOWED', 'x'),
    );
    await waitForLoaded();

    await userEvent.click(screen.getByRole('switch'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'המסחר בבורסה האמיתית סגור באתר כרגע',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent('REAL_MONEY');
  });
});

describe('a bot of the real exchange - its page', () => {
  it('wears the sign next to its state', async () => {
    const client = createFakeBotsClient();
    client.getConnection.mockResolvedValue(real('conn-1'));
    renderApp(
      <Routes>
        <Route path="/bots/:id" element={<BotPage />} />
        <Route path="*" element={<p>not found page</p>} />
      </Routes>,
      { route: '/bots/conn-1', botsClient: client },
    );
    await waitForLoaded();

    expect(within(document.querySelector('main header')!).getByText('כסף אמיתי')).toBeVisible();
  });
});

describe('moving a bot of the real exchange to another account', () => {
  const renderSwitch = (connection: ReturnType<typeof real>) => {
    const client = createFakeBotsClient();
    client.getConnection.mockResolvedValue(connection);
    client.getGuide.mockResolvedValue({
      exchange: 'binance',
      steps: [],
      version: 0,
      updatedAt: null,
    });
    client.switchConnectionAccount.mockResolvedValue(
      sampleConnection({
        id: connection.id,
        account: sampleConnectionAccount({ network: connection.account.network, label: 'חדש' }),
      }),
    );
    renderApp(
      <Routes>
        <Route path="/bots/:id/switch-account" element={<SwitchAccountPage />} />
        <Route path="/bots" element={<p>my bots page</p>} />
      </Routes>,
      {
        route: `/bots/${connection.id}/switch-account?exchange=binance&step=connect`,
        botsClient: client,
      },
    );
    return client;
  };

  const toConfirmation = async () => {
    await waitForLoaded();
    await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חדש');
    await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'new-sub');
    await userEvent.type(screen.getByLabelText('מפתח API'), 'a-key-of-the-new-account');
    await userEvent.type(screen.getByLabelText('סוד API'), 'a-secret-of-the-new-account');
    await userEvent.click(screen.getByRole('button', { name: 'בדיקת המפתח והמשך' }));
    await screen.findByRole('heading', { name: 'אישור החלפת חשבון' });
  };

  it('says what the key must be on the key screen, and checks the key with no password: nothing is saved by checking', async () => {
    const client = renderSwitch(real());
    await waitForLoaded();

    expect(screen.getByText(/זה חיבור בכסף אמיתי/)).toBeInTheDocument();
    expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    await toConfirmation();
    expect(client.checkConnectionAccount).toHaveBeenCalledWith('conn-1', {
      exchange: 'binance',
      apiKey: 'a-key-of-the-new-account',
      apiSecret: 'a-secret-of-the-new-account',
    });
  });

  it('asks for the password and the code on the confirmation, and sends them with the move', async () => {
    const client = renderSwitch(real());
    await toConfirmation();

    await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), PASSWORD);
    await userEvent.type(screen.getByLabelText('קוד אימות'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

    await waitFor(() => expect(client.switchConnectionAccount).toHaveBeenCalledTimes(1));
    expect(client.switchConnectionAccount.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ currentPassword: PASSWORD, twoFactorCode: '123456' }),
    );
    expect(await screen.findByRole('heading', { name: 'החשבון הוחלף' })).toBeInTheDocument();
  });

  it('does not move the bot without them, and puts the focus on the first field that needs fixing', async () => {
    const client = renderSwitch(real());
    await toConfirmation();

    await userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

    expect(client.switchConnectionAccount).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText('סיסמה נוכחית')).toHaveFocus());
    expect(screen.getByLabelText('סיסמה נוכחית')).toHaveAttribute('aria-invalid', 'true');
  });

  it('says a wrong code under the code, never as the failure of the move, and drops the password and the code', async () => {
    const client = renderSwitch(real());
    client.switchConnectionAccount.mockRejectedValue(
      new ApiError(401, 'INVALID_TWO_FACTOR_CODE', 'x'),
    );
    await toConfirmation();

    await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), PASSWORD);
    await userEvent.type(screen.getByLabelText('קוד אימות'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

    await waitFor(() =>
      expect(screen.getByLabelText('קוד אימות')).toHaveAttribute('aria-invalid', 'true'),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('סיסמה נוכחית')).toHaveValue('');
  });

  it('does not keep the password and the code when the person goes back to the key: they were typed for that confirmation', async () => {
    renderSwitch(real());
    await toConfirmation();
    await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), PASSWORD);
    await userEvent.type(screen.getByLabelText('קוד אימות'), '123456');

    await userEvent.click(screen.getByRole('button', { name: 'חזרה לעריכה' }));
    await userEvent.click(await screen.findByRole('button', { name: 'בדיקת המפתח והמשך' }));
    await screen.findByRole('heading', { name: 'אישור החלפת חשבון' });

    expect(screen.getByLabelText('סיסמה נוכחית')).toHaveValue('');
    expect(screen.getByLabelText('קוד אימות')).toHaveValue('');
  });

  it('asks nothing of the kind for a bot of play money, and sends the move as it always was', async () => {
    const client = renderSwitch(play('conn-2'));
    await toConfirmation();

    expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

    await waitFor(() => expect(client.switchConnectionAccount).toHaveBeenCalledTimes(1));
    expect(client.switchConnectionAccount.mock.calls[0]?.[1]).not.toHaveProperty('currentPassword');
    expect(client.switchConnectionAccount.mock.calls[0]?.[1]).not.toHaveProperty('twoFactorCode');
  });
});
