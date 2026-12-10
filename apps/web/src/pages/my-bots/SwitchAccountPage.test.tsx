import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { GuideStep } from '@app/shared';
import type { ConnectionBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { expectAvailable, expectUnavailable } from '../../test/availability.js';
import {
  createFakeBotsClient,
  sampleConnection,
  sampleConnectionAccount,
  sampleGuide,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { SwitchAccountPage } from './SwitchAccountPage.js';
import { waitForLoaded } from '../../test/loading.js';

const ROUTE = '/bots/conn-1/switch-account';

const NEW_KEY = 'a-key-of-the-new-account';
const NEW_SECRET = 'a-secret-of-the-new-account';

/** Shows where the flow currently is, so a test can assert what the URL does - and does not - hold. */
const Where = () => {
  const { search } = useLocation();
  return <p data-testid="where">{search}</p>;
};

const where = () => screen.getByTestId('where').textContent;

const renderPage = (botsClient = createFakeBotsClient(), route = ROUTE) => {
  renderApp(
    <Routes>
      <Route
        path="/bots/:id/switch-account"
        element={
          <>
            <SwitchAccountPage />
            <Where />
          </>
        }
      />
      <Route path="/bots" element={<p>my bots page</p>} />
      <Route path="/strategies/:id" element={<p>strategy page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

const oneStep: GuideStep[] = [
  {
    id: 's1',
    title: 'יצירת מפתח',
    blocks: [{ id: 'b1', type: 'paragraph', text: 'לוחצים על יצירה.' }],
  },
];

/** A bot on "חשבון ישן", of a strategy that runs on Binance, with an empty guide unless told. */
const setup = ({
  steps = [],
  botOverrides = {},
}: {
  steps?: GuideStep[];
  botOverrides?: Partial<ConnectionBot>;
} = {}) => {
  const client = createFakeBotsClient();
  client.getConnection.mockResolvedValue(
    sampleConnection({
      id: 'conn-1',
      botId: 'bot-1',
      bot: {
        id: 'bot-1',
        name: 'BTC 1D',
        symbol: 'BTCUSDT',
        timeframe: '1D',
        status: 'active',
        supportedExchanges: ['binance'],
        ...botOverrides,
      },
      account: sampleConnectionAccount({ label: 'חשבון ישן' }),
    }),
  );
  // The catalog answers 404 for a strategy that is not active, and the page must never need it.
  client.getBot.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
  client.getGuide.mockResolvedValue(sampleGuide({ version: steps.length > 0 ? 1 : 0, steps }));
  client.switchConnectionAccount.mockResolvedValue(
    sampleConnection({
      id: 'conn-1',
      account: sampleConnectionAccount({ label: 'חשבון חדש', subAccountRef: 'new-sub' }),
    }),
  );
  return client;
};

const KEY_ROUTE = `${ROUTE}?exchange=binance&step=connect`;

const fillKeyForm = async () => {
  await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון חדש');
  await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'new-sub');
  await userEvent.type(screen.getByLabelText('מפתח API'), NEW_KEY);
  await userEvent.type(screen.getByLabelText('סוד API'), NEW_SECRET);
};

const check = () => userEvent.click(screen.getByRole('button', { name: 'בדיקת המפתח והמשך' }));
const confirm = () => userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

/** Through the key form to the confirmation screen. */
const reachConfirmation = async (client = setup()) => {
  renderPage(client, KEY_ROUTE);
  await waitForLoaded();
  await fillKeyForm();
  await check();
  await screen.findByRole('heading', { name: 'אישור החלפת חשבון' });
  return client;
};

describe('SwitchAccountPage', () => {
  describe('before the flow', () => {
    it('shows a spinner, then which bot is being moved and where it is now', async () => {
      renderPage(setup());

      expect(screen.getByRole('status')).toBeInTheDocument();
      await waitForLoaded();

      expect(
        screen.getByRole('heading', { level: 1, name: 'החלפת חשבון מסחר' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'BTC 1D' })).toHaveAttribute(
        'href',
        '/strategies/bot-1',
      );
      expect(screen.getByText('מחובר כרגע ל-Binance · חשבון ישן')).toBeInTheDocument();
    });

    it('says up front that nothing is saved until the end, and offers a way out', async () => {
      const client = setup();
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByText(/שום דבר לא נשמר עד שתאשרו בסוף/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'ביטול וחזרה לבוטים' })).toHaveAttribute(
        'href',
        '/bots',
      );
      expect(client.checkConnectionAccount).not.toHaveBeenCalled();
      expect(client.switchConnectionAccount).not.toHaveBeenCalled();
    });

    it('starts at the choice of an exchange, and goes into the guide for the one picked', async () => {
      renderPage(setup({ steps: oneStep }));
      await waitForLoaded();
      // The focus moves in an effect after the page shows: under load it is not there yet at once.
      await waitFor(() =>
        expect(screen.getByRole('heading', { name: 'בחירת בורסה' })).toHaveFocus(),
      );

      await userEvent.click(screen.getByRole('button', { name: 'Binance' }));

      expect(await screen.findByRole('heading', { name: 'יצירת מפתח' })).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance');
    });

    it('offers only exchanges the strategy and the site both support', async () => {
      renderPage(setup({ botOverrides: { supportedExchanges: ['binance', 'bybit'] } }));
      await waitForLoaded();

      expect(screen.getByRole('button', { name: 'Binance' })).toBeEnabled();
      expect(screen.getByRole('button', { name: /Bybit/ })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });

    it.each(['?exchange=bybit&step=connect', '?exchange=kraken', '?exchange='])(
      'ignores %s, which names an exchange it cannot use, and shows the choice again',
      async (query) => {
        renderPage(setup(), `${ROUTE}${query}`);
        await waitForLoaded();

        expect(screen.getByRole('heading', { name: 'בחירת בורסה' })).toBeInTheDocument();
        expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
      },
    );

    it('does not hold the move back for a strategy an admin switched off - the catalog would say 404 for it', async () => {
      const client = setup({ botOverrides: { status: 'paused' } });
      renderPage(client, KEY_ROUTE);
      await waitForLoaded();

      expect(screen.getByLabelText('מפתח API')).toBeInTheDocument();
      // The strategy is read from the bot itself, and has no page to link to while it is off.
      expect(client.getBot).not.toHaveBeenCalled();
      expect(screen.getByText('BTC 1D')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'BTC 1D' })).not.toBeInTheDocument();
    });

    it('shows "not found" for a bot whose strategy is gone - there is nothing to offer', async () => {
      const client = createFakeBotsClient();
      client.getConnection.mockResolvedValue(sampleConnection({ id: 'conn-1', bot: null }));
      renderPage(client);

      expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
    });

    it('shows "not found" for a bot that is not the caller’s, or does not exist', async () => {
      const client = createFakeBotsClient();
      client.getConnection.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
      renderPage(client);

      expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
    });

    it('shows the error when loading fails for another reason', async () => {
      const client = createFakeBotsClient();
      client.getConnection.mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x'));
      renderPage(client);

      expect(await screen.findByRole('alert')).toHaveTextContent('השירות אינו זמין כרגע');
    });

    it('redirects to /verify-email when loading reports an unverified email', async () => {
      const client = createFakeBotsClient();
      client.getConnection.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderPage(client);

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });
  });

  describe('the guide and the key form', () => {
    it('walks the exchange’s guide first, then reaches the key form', async () => {
      renderPage(setup({ steps: oneStep }), `${ROUTE}?exchange=binance`);
      await waitForLoaded();

      await userEvent.click(await screen.findByRole('button', { name: 'להזנת המפתח' }));

      expect(await screen.findByLabelText('מפתח API')).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=connect');
    });

    it('asks for the new sub-account by name, reference, key and secret - nothing about the old one', async () => {
      renderPage(setup(), KEY_ROUTE);
      await waitForLoaded();

      expect(screen.getByLabelText('שם התת-חשבון')).toHaveValue('');
      expect(screen.getByLabelText('השם של התת-חשבון בבורסה')).toHaveValue('');
      expect(screen.getByLabelText('מפתח API')).toHaveValue('');
      expect(screen.getByLabelText('סוד API')).toHaveAttribute('type', 'password');
      // The saved e-mail and password of this site never land in a key: the secret is a "new password" for the browser.
      expect(screen.getByLabelText('מפתח API')).toHaveAttribute('autocomplete', 'off');
      expect(screen.getByLabelText('סוד API')).toHaveAttribute('autocomplete', 'new-password');
      expect(screen.getByText(/המדריך לבורסה הזו עדיין לא נכתב/)).toBeInTheDocument();
    });

    it('only asks the exchange about the key when it is sent - nothing is saved yet', async () => {
      const client = setup();
      renderPage(client, KEY_ROUTE);
      await waitForLoaded();
      await fillKeyForm();

      await check();

      expect(client.checkConnectionAccount).toHaveBeenCalledTimes(1);
      expect(client.checkConnectionAccount).toHaveBeenCalledWith('conn-1', {
        exchange: 'binance',
        apiKey: NEW_KEY,
        apiSecret: NEW_SECRET,
      });
      expect(client.switchConnectionAccount).not.toHaveBeenCalled();
    });

    it('does not call the API for an empty form, and names every missing field', async () => {
      const client = setup();
      renderPage(client, KEY_ROUTE);
      await waitForLoaded();

      await check();

      expect(screen.getByText('נא להזין שם לתת-החשבון')).toBeInTheDocument();
      expect(screen.getByText('נא להזין מפתח API')).toBeInTheDocument();
      expect(client.checkConnectionAccount).not.toHaveBeenCalled();
    });

    it.each([
      [422, 'WITHDRAWAL_PERMISSION_DETECTED', 'מאפשר משיכת כספים'],
      [422, 'SAME_EXCHANGE_ACCOUNT', 'החלפת מפתח'],
      [409, 'EXCHANGE_ACCOUNT_TAKEN', 'כבר מחובר לאתר'],
      [422, 'EXCHANGE_KEY_REJECTED', 'הבורסה דחתה את המפתח'],
      [503, 'SERVICE_UNAVAILABLE', 'השירות אינו זמין כרגע'],
    ])(
      'says why a key is refused (%i %s), stays on the form, and keeps what was typed',
      async (status, code, message) => {
        const client = setup();
        client.checkConnectionAccount.mockRejectedValue(new ApiError(status, code, 'x'));
        renderPage(client, KEY_ROUTE);
        await waitForLoaded();
        await fillKeyForm();

        await check();

        expect(await screen.findByRole('alert')).toHaveTextContent(message);
        expect(screen.getByLabelText('מפתח API')).toHaveValue(NEW_KEY);
        expect(screen.getByLabelText('סוד API')).toHaveValue(NEW_SECRET);
        expect(
          screen.queryByRole('heading', { name: 'אישור החלפת חשבון' }),
        ).not.toBeInTheDocument();
        expect(client.switchConnectionAccount).not.toHaveBeenCalled();
      },
    );

    it('redirects to /verify-email when checking reports an unverified email', async () => {
      const client = setup();
      client.checkConnectionAccount.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderPage(client, KEY_ROUTE);
      await waitForLoaded();
      await fillKeyForm();

      await check();

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });

    it('goes back to the choice of an exchange from the first screen, and forgets what was typed', async () => {
      renderPage(setup(), KEY_ROUTE);
      await waitForLoaded();
      await fillKeyForm();

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));
      expect(await screen.findByRole('heading', { name: 'בחירת בורסה' })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Binance' }));

      expect(await screen.findByLabelText('מפתח API')).toHaveValue('');
    });
  });

  describe('the confirmation', () => {
    it('shows the old and the new account, and says what the move does not do', async () => {
      await reachConfirmation();

      // The focus arrives after the screen is drawn (an effect): under load it is not there at the
      // first look, which is why this waits for it like the other focus checks of this file.
      await waitFor(() =>
        expect(screen.getByRole('heading', { name: 'אישור החלפת חשבון' })).toHaveFocus(),
      );
      expect(screen.getByText('שום דבר עדיין לא נשמר', { exact: false })).toBeInTheDocument();
      const [current, next] = screen.getAllByRole('definition');
      expect(current).toHaveTextContent('Binance · חשבון ישן');
      expect(next).toHaveTextContent('Binance · חשבון חדש');
      // Each point leads with a short bold sentence, so the screen can be read in three beats.
      const facts = within(screen.getByRole('note')).getByRole('list');
      expect(within(facts).getByText('הבוט עובר לחשבון החדש.')).toBeInTheDocument();
      expect(within(facts).getByText(/מרגע האישור הוא שולח\s+פקודות רק אליו/)).toBeInTheDocument();
      expect(within(facts).getByText('הכסף והפוזיציה לא עוברים לבד.')).toBeInTheDocument();
      expect(within(facts).getByText(/אם הוא מחזיק כרגע מטבע, העבירו אותו/)).toBeInTheDocument();
      expect(within(facts).getByText('המפתח הישן עדיין תקף בבורסה')).toBeInTheDocument();
    });

    it('can be abandoned from here: a way out to the bots, and nothing is sent', async () => {
      const client = await reachConfirmation();

      await userEvent.click(screen.getByRole('link', { name: 'ביטול וחזרה לבוטים' }));

      expect(await screen.findByText('my bots page')).toBeInTheDocument();
      expect(client.switchConnectionAccount).not.toHaveBeenCalled();
    });

    it('takes the way out away while the move is being written - its result must not be missed', async () => {
      const client = setup();
      client.switchConnectionAccount.mockReturnValue(new Promise(() => undefined));
      await reachConfirmation(client);

      await confirm();

      expect(screen.queryByRole('link', { name: 'ביטול וחזרה לבוטים' })).not.toBeInTheDocument();
    });

    it('is a place in the URL, but the key and the secret are not', async () => {
      await reachConfirmation();

      expect(where()).toBe('?exchange=binance&step=confirm');
      expect(where()).not.toContain(NEW_KEY);
      expect(where()).not.toContain(NEW_SECRET);
    });

    it('moves the bot only when the user confirms, with everything the server needs to check it again', async () => {
      const client = await reachConfirmation();
      expect(client.switchConnectionAccount).not.toHaveBeenCalled();

      await confirm();

      await screen.findByRole('heading', { name: 'החשבון הוחלף' });
      expect(client.switchConnectionAccount).toHaveBeenCalledTimes(1);
      expect(client.switchConnectionAccount).toHaveBeenCalledWith('conn-1', {
        exchange: 'binance',
        label: 'חשבון חדש',
        subAccountRef: 'new-sub',
        apiKey: NEW_KEY,
        apiSecret: NEW_SECRET,
        // The account the user was shown: the server refuses the move if the bot is elsewhere now.
        expectedAccount: '0123456789abcdef0123456789abcdef',
      });
    });

    it('goes back to the form with what was typed, and sends nothing', async () => {
      const client = await reachConfirmation();

      await userEvent.click(screen.getByRole('button', { name: 'חזרה לעריכה' }));

      expect(await screen.findByLabelText('שם התת-חשבון')).toHaveValue('חשבון חדש');
      expect(screen.getByLabelText('השם של התת-חשבון בבורסה')).toHaveValue('new-sub');
      expect(screen.getByLabelText('מפתח API')).toHaveValue(NEW_KEY);
      expect(screen.getByLabelText('סוד API')).toHaveValue(NEW_SECRET);
      expect(client.switchConnectionAccount).not.toHaveBeenCalled();
      expect(where()).toBe('?exchange=binance&step=connect');
    });

    it('does not show the confirmation for a key nobody checked - a refresh lands on the key form', async () => {
      const client = setup();
      renderPage(client, `${ROUTE}?exchange=binance&step=confirm`);
      await waitForLoaded();

      expect(screen.queryByRole('heading', { name: 'אישור החלפת חשבון' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('מפתח API')).toHaveValue('');
      expect(client.switchConnectionAccount).not.toHaveBeenCalled();
    });

    it('holds both buttons while the move is being written, and writes it once', async () => {
      const client = setup();
      client.switchConnectionAccount.mockReturnValue(new Promise(() => undefined));
      await reachConfirmation(client);

      await confirm();
      await userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

      expectUnavailable(screen.getByRole('button', { name: 'אישור והחלפה' }));
      expectUnavailable(screen.getByRole('button', { name: 'חזרה לעריכה' }));
      expect(client.switchConnectionAccount).toHaveBeenCalledTimes(1);
    });

    describe('a signal being executed right now', () => {
      it('waits with a clear notice - not an error - keeps the screen, and lets the user try again', async () => {
        const client = setup();
        client.switchConnectionAccount
          .mockRejectedValueOnce(new ApiError(409, 'SIGNAL_IN_PROGRESS', 'x'))
          .mockResolvedValueOnce(sampleConnection({ id: 'conn-1' }));
        await reachConfirmation(client);

        await confirm();

        const notice = await screen.findByRole('status');
        expect(notice).toHaveTextContent('הבוט באמצע פעולה');
        expect(notice).toHaveTextContent('ההחלפה עוד לא בוצעה');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'אישור החלפת חשבון' })).toBeInTheDocument();
        expectAvailable(screen.getByRole('button', { name: 'אישור והחלפה' }));

        await confirm();

        expect(await screen.findByRole('heading', { name: 'החשבון הוחלף' })).toBeInTheDocument();
        expect(client.switchConnectionAccount).toHaveBeenCalledTimes(2);
      });
    });

    it.each([
      [409, 'EXCHANGE_ACCOUNT_TAKEN', 'כבר מחובר לאתר'],
      [409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'השתנה בינתיים'],
      [422, 'WITHDRAWAL_PERMISSION_DETECTED', 'מאפשר משיכת כספים'],
      [503, 'SERVICE_UNAVAILABLE', 'השירות אינו זמין כרגע'],
      [404, 'NOT_FOUND', 'הפריט לא נמצא'],
    ])('says %i %s as an error, and the bot stays where it was', async (status, code, message) => {
      const client = setup();
      client.switchConnectionAccount.mockRejectedValue(new ApiError(status, code, 'x'));
      await reachConfirmation(client);

      await confirm();

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByRole('heading', { name: 'אישור החלפת חשבון' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'החשבון הוחלף' })).not.toBeInTheDocument();
      // The user can still go back and change what they typed.
      expectAvailable(screen.getByRole('button', { name: 'חזרה לעריכה' }));
    });

    it.each([
      [409, 'SIGNAL_IN_PROGRESS'],
      [409, 'EXCHANGE_ACCOUNT_TAKEN'],
    ])(
      'puts the user back on the confirm button after %i %s: the next thing to do is to press it again',
      async (status, code) => {
        const client = setup();
        client.switchConnectionAccount.mockRejectedValue(new ApiError(status, code, 'x'));
        await reachConfirmation(client);

        await confirm();

        await waitFor(() =>
          expect(screen.getByRole('button', { name: 'אישור והחלפה' })).toHaveFocus(),
        );
      },
    );

    describe('when the bot is on another account than the one this page showed', () => {
      const elsewhere = () =>
        sampleConnection({
          id: 'conn-1',
          account: sampleConnectionAccount({ label: 'חשבון מלשונית אחרת', token: 'f'.repeat(32) }),
        });

      it('says so, shows what is connected now, and asks for a new confirmation of that', async () => {
        const client = setup();
        client.switchConnectionAccount.mockRejectedValueOnce(
          new ApiError(409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'x'),
        );
        await reachConfirmation(client);
        client.getConnection.mockResolvedValue(elsewhere());

        await confirm();

        await screen.findByText('מחובר כרגע ל-Binance · חשבון מלשונית אחרת');
        expect(screen.getByRole('alert')).toHaveTextContent('השתנה בינתיים');
        expect(screen.getAllByRole('definition')[0]).toHaveTextContent(
          'Binance · חשבון מלשונית אחרת',
        );
        // The next confirmation is of the account that is on screen now.
        await confirm();
        await screen.findByRole('heading', { name: 'החשבון הוחלף' });
        expect(client.switchConnectionAccount).toHaveBeenCalledTimes(2);
        expect(client.switchConnectionAccount).toHaveBeenLastCalledWith(
          'conn-1',
          expect.objectContaining({ expectedAccount: 'f'.repeat(32) }),
        );
      });

      it('shows "not found" when the bot is gone by the time the page looks again', async () => {
        const client = setup();
        client.switchConnectionAccount.mockRejectedValueOnce(
          new ApiError(409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'x'),
        );
        await reachConfirmation(client);
        client.getConnection.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));

        await confirm();

        expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
      });

      it('sends the user to verify the email when looking again reports it is not verified', async () => {
        const client = setup();
        client.switchConnectionAccount.mockRejectedValueOnce(
          new ApiError(409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'x'),
        );
        await reachConfirmation(client);
        client.getConnection.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));

        await confirm();

        expect(await screen.findByText('verify page')).toBeInTheDocument();
      });

      it('is a success, not an error, when that account is the very one this page was moving the bot to', async () => {
        const client = setup();
        client.switchConnectionAccount.mockRejectedValueOnce(
          new ApiError(409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'x'),
        );
        await reachConfirmation(client);
        // An earlier try went through and only its answer got lost.
        client.getConnection.mockResolvedValue(
          sampleConnection({
            id: 'conn-1',
            account: sampleConnectionAccount({
              label: 'חשבון חדש',
              subAccountRef: 'new-sub',
              token: 'e'.repeat(32),
            }),
          }),
        );

        await confirm();

        expect(await screen.findByRole('heading', { name: 'החשבון הוחלף' })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(client.switchConnectionAccount).toHaveBeenCalledTimes(1);
      });
    });

    it('redirects to /verify-email when the move reports an unverified email', async () => {
      const client = setup();
      client.switchConnectionAccount.mockRejectedValue(
        new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'),
      );
      await reachConfirmation(client);

      await confirm();

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });
  });

  describe('after the move', () => {
    it('says where the bot is now, that its state did not change, and that the old key still works at the exchange', async () => {
      const client = await reachConfirmation();
      await confirm();

      const heading = await screen.findByRole('heading', { name: 'החשבון הוחלף' });

      await waitFor(() => expect(heading).toHaveFocus());
      expect(screen.getByText(/הבוט מחובר עכשיו ל-Binance · חשבון חדש/)).toBeInTheDocument();
      expect(screen.getByText(/מצב הבוט \(פעיל או כבוי\) לא השתנה/)).toBeInTheDocument();
      expect(screen.getByText(/עדיין תקף בבורסה - מחקו אותו שם/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'חזרה לבוטים' })).toHaveAttribute('href', '/bots');
      expect(client.switchConnectionAccount).toHaveBeenCalledTimes(1);
    });

    it('offers no way to send the same move twice, and no form with the secret in it', async () => {
      await reachConfirmation();
      await confirm();
      await screen.findByRole('heading', { name: 'החשבון הוחלף' });

      expect(screen.queryByRole('button', { name: 'אישור והחלפה' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('סוד API')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
    });
  });

  it('does not pull the user back into the flow when they left while the key was being checked', async () => {
    const client = setup();
    let finish: () => void = () => undefined;
    client.checkConnectionAccount.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    renderPage(client, KEY_ROUTE);
    await waitForLoaded();
    await fillKeyForm();
    await check();

    await userEvent.click(screen.getByRole('link', { name: 'ביטול וחזרה לבוטים' }));
    await screen.findByText('my bots page');
    finish();
    // Give the late answer its chance to misbehave.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.getByText('my bots page')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'אישור החלפת חשבון' })).not.toBeInTheDocument();
  });

  it('leaves without a trace when the user cancels: nothing was sent', async () => {
    const client = setup();
    renderPage(client, KEY_ROUTE);
    await waitForLoaded();
    await fillKeyForm();

    await userEvent.click(screen.getByRole('link', { name: 'ביטול וחזרה לבוטים' }));

    await waitFor(() => expect(screen.getByText('my bots page')).toBeInTheDocument());
    expect(client.checkConnectionAccount).not.toHaveBeenCalled();
    expect(client.switchConnectionAccount).not.toHaveBeenCalled();
  });
});

/** What a page may carry, as the design has it (docs/design/trading.md, round 3): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('SwitchAccountPage - the new look (docs/design/trading.md, round 3)', () => {
  it('has the confirmation as the last dot of the line, locked (aria-disabled) until a key was checked', async () => {
    renderPage(setup(), KEY_ROUTE);
    await waitForLoaded();

    const confirmDot = screen.getByRole('button', { name: /אישור ההחלפה/ });
    expect(confirmDot).toHaveAttribute('aria-disabled', 'true');
    expect(confirmDot).not.toBeDisabled();
    await userEvent.click(confirmDot);
    expect(screen.queryByRole('heading', { name: 'אישור החלפת חשבון' })).not.toBeInTheDocument();
  });

  it('has no risk box on the key screen (the bot was started already), and the orange is "בדיקת המפתח והמשך"', async () => {
    renderPage(setup(), KEY_ROUTE);
    await waitForLoaded();

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(filledOnes()).toEqual([screen.getByRole('button', { name: 'בדיקת המפתח והמשך' })]);
    expect(orOf()).toBeNull();
  });

  it('on the confirmation: the orange is "אישור והחלפה", "חזרה לעריכה" is an outline, the three points are in the serious zone', async () => {
    await reachConfirmation();

    expect(filledOnes()).toEqual([screen.getByRole('button', { name: 'אישור והחלפה' })]);
    expect(screen.getByRole('button', { name: 'חזרה לעריכה' }).className).toContain(
      'border-line-strong',
    );
    expect(within(screen.getByRole('note')).getAllByRole('listitem')).toHaveLength(3);
    // The confirmation is the current dot and its place in the line is the last.
    expect(screen.getByRole('button', { name: /אישור ההחלפה/ })).toHaveAttribute(
      'aria-current',
      'step',
    );
  });

  it('holds the line of dots while the move is being written, so a refusal is not lost with the confirmation', async () => {
    const client = await reachConfirmation();
    let refuse!: (error: unknown) => void;
    client.switchConnectionAccount.mockReturnValue(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

    const dots = screen
      .getAllByRole('button')
      .filter((button) => /^שלב [0-9]+ מתוך/.test(button.getAttribute('aria-label') ?? ''));
    expect(dots.length).toBeGreaterThan(2);
    for (const dot of dots) expect(dot).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(dots[0]!);
    expect(screen.getByRole('heading', { name: 'אישור החלפת חשבון' })).toBeInTheDocument();
    refuse(new ApiError(409, 'SIGNAL_IN_PROGRESS', 'x'));

    expect(await screen.findByText('הבוט באמצע פעולה')).toBeVisible();
  });

  it('after the move: one orange button back to the bots, and the old key in the serious zone', async () => {
    const client = await reachConfirmation();
    client.switchConnectionAccount.mockResolvedValue(
      sampleConnection({ account: sampleConnectionAccount({ label: 'חשבון חדש' }) }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'אישור והחלפה' }));

    expect(await screen.findByRole('heading', { name: 'החשבון הוחלף' })).toBeVisible();
    expect(filledOnes()).toEqual([screen.getByRole('link', { name: 'חזרה לבוטים' })]);
    expect(screen.getByRole('note')).toHaveTextContent('עדיין תקף בבורסה');
  });
});
