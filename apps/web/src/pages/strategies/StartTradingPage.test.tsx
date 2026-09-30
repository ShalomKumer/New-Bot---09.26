import { fireEvent, screen, waitFor, waitForElementToBeRemoved } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { GuideStep } from '@app/shared';
import { ApiError } from '../../api/http.js';
import {
  createFakeBotsClient,
  sampleCatalogBot,
  sampleConnection,
  sampleExchangeAccount,
  sampleGuide,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StartTradingPage } from './StartTradingPage.js';

const START = '/strategies/bot-1/start';
const IMAGE_ID = 'a'.repeat(24);

/** Shows where the flow currently is, so a test can assert the URL it keeps its place in. */
const Where = () => {
  const { search } = useLocation();
  return <p data-testid="where">{search}</p>;
};

const renderPage = (botsClient = createFakeBotsClient(), route = START) => {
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

const twoSteps: GuideStep[] = [
  {
    id: 's1',
    title: 'פתיחת תת-חשבון',
    blocks: [
      { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' },
      { id: 'b2', type: 'image', imageId: IMAGE_ID, alt: 'מסך ההגדרות' },
    ],
  },
  {
    id: 's2',
    title: 'יצירת מפתח',
    blocks: [{ id: 'b3', type: 'paragraph', text: 'לוחצים על יצירה.' }],
  },
];

/** A client whose strategy runs on Binance, with the given accounts/connections and guide. */
const setup = ({
  accounts = [],
  connections = [],
  steps = twoSteps,
  botOverrides = {},
}: {
  accounts?: ReturnType<typeof sampleExchangeAccount>[];
  connections?: ReturnType<typeof sampleConnection>[];
  steps?: GuideStep[];
  botOverrides?: Parameters<typeof sampleCatalogBot>[0];
} = {}) => {
  const client = createFakeBotsClient();
  client.getBot.mockResolvedValue(
    sampleCatalogBot({
      id: 'bot-1',
      name: 'BTC 1D',
      supportedExchanges: ['binance'],
      ...botOverrides,
    }),
  );
  client.listExchangeAccounts.mockResolvedValue(accounts);
  client.listConnections.mockResolvedValue(connections);
  client.getGuide.mockResolvedValue(sampleGuide({ version: steps.length > 0 ? 1 : 0, steps }));
  return client;
};

const fillKeyForm = async () => {
  await userEvent.type(screen.getByLabelText('שם החשבון'), 'חשבון בוט BTC');
  await userEvent.type(screen.getByLabelText('מזהה חשבון המשנה'), 'sub-1');
  await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
  await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
};

const where = () => screen.getByTestId('where').textContent;

describe('StartTradingPage', () => {
  describe('before the flow', () => {
    it('shows a spinner, then which strategy the user is starting', async () => {
      const client = setup();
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

    it('redirects to /verify-email when loading reports an unverified email', async () => {
      const client = createFakeBotsClient();
      client.getBot.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderPage(client);

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });

    it('offers nothing to start for a strategy that is not active, even with a free account', async () => {
      const client = setup({
        accounts: [sampleExchangeAccount({ exchange: 'binance' })],
        botOverrides: { status: 'paused' },
      });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      expect(
        screen.getByText('האסטרטגיה אינה פעילה כרגע, ולכן אי אפשר להתחיל לסחור בה.'),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('חשבון בורסה')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'בחירת בורסה' })).not.toBeInTheDocument();
      expect(client.getGuide).not.toHaveBeenCalled();
    });

    it('points to "my bots" instead of the flow when the user already runs this strategy', async () => {
      const client = setup({
        accounts: [sampleExchangeAccount({ id: 'free', exchange: 'binance' })],
        connections: [sampleConnection({ botId: 'bot-1', exchangeAccountId: 'busy' })],
      });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      expect(screen.getByText(/כבר יש לך בוט על האסטרטגיה הזו/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'לבוטים שלי' })).toHaveAttribute('href', '/bots');
      expect(screen.queryByLabelText('חשבון בורסה')).not.toBeInTheDocument();
      expect(client.getGuide).not.toHaveBeenCalled();
    });
  });

  describe('choosing an exchange', () => {
    it('lists every exchange, and lets the user pick one the strategy and the site both support', async () => {
      const client = setup();
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByRole('button', { name: 'Binance' })).toBeEnabled();
      // Modelled, but the site has no connection to it yet.
      const bybit = screen.getByRole('button', { name: /Bybit/ });
      expect(bybit).toBeDisabled();
      expect(bybit).toHaveTextContent('בקרוב');

      await userEvent.click(screen.getByRole('button', { name: 'Binance' }));

      expect(where()).toBe('?exchange=binance');
      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
    });

    it('moves focus to the new screen, so the pressed button vanishing does not strand the user', async () => {
      const client = setup();
      renderPage(client);
      await waitForLoaded();
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2, name: 'בחירת בורסה' })).toHaveFocus(),
      );

      await userEvent.click(screen.getByRole('button', { name: 'Binance' }));

      const guideHeading = await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });
      await waitFor(() => expect(guideHeading).toHaveFocus());

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      const pickerHeading = await screen.findByRole('heading', { level: 2, name: 'בחירת בורסה' });
      await waitFor(() => expect(pickerHeading).toHaveFocus());
    });

    it('does not offer an exchange the strategy does not run on, and says why', async () => {
      const client = setup({ botOverrides: { supportedExchanges: ['bybit'] } });
      renderPage(client);
      await waitForLoaded();

      const binance = screen.getByRole('button', { name: /Binance/ });
      expect(binance).toBeDisabled();
      expect(binance).toHaveTextContent('האסטרטגיה הזו אינה נתמכת בבורסה הזו');
    });

    it.each(['kraken', 'bybit', 'BINANCE', ''])(
      'ignores an exchange in the address that cannot be used (%j), and asks again',
      async (exchange) => {
        const client = setup();
        renderPage(client, `${START}?exchange=${exchange}&step=2`);
        await waitForLoaded();

        expect(screen.getByRole('heading', { level: 2, name: 'בחירת בורסה' })).toBeInTheDocument();
        expect(client.getGuide).not.toHaveBeenCalled();
      },
    );
  });

  describe('with a sub-account that is already connected', () => {
    const free = (overrides = {}) =>
      sampleExchangeAccount({
        id: 'acct-1',
        label: 'החשבון שלי',
        exchange: 'binance',
        ...overrides,
      });

    it('offers it, with a way to connect a new one instead', async () => {
      const client = setup({ accounts: [free()] });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      expect(screen.getByLabelText('חשבון בורסה')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'חיבור תת-חשבון חדש' })).toBeInTheDocument();
      expect(client.getGuide).not.toHaveBeenCalled();
    });

    it('goes to the guide when the user chooses to connect a new sub-account', async () => {
      const client = setup({ accounts: [free()] });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      await userEvent.click(screen.getByRole('button', { name: 'חיבור תת-חשבון חדש' }));

      expect(where()).toBe('?exchange=binance&step=1');
      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
    });

    it('only offers usable accounts on the chosen exchange', async () => {
      const client = setup({
        accounts: [
          free({ id: 'good', label: 'מתאים' }),
          free({ id: 'broken', label: 'לא תקין', isUsable: false }),
          free({ id: 'other', label: 'בורסה אחרת', exchange: 'bybit' }),
        ],
      });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      expect(screen.getByRole('option', { name: 'מתאים' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'לא תקין' })).not.toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'בורסה אחרת' })).not.toBeInTheDocument();
    });

    it('does not offer an account that already runs another bot', async () => {
      const client = setup({
        accounts: [free({ id: 'busy', label: 'תפוס' }), free({ id: 'free', label: 'פנוי' })],
        connections: [sampleConnection({ botId: 'other-bot', exchangeAccountId: 'busy' })],
      });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      expect(screen.getByRole('option', { name: 'פנוי' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'תפוס' })).not.toBeInTheDocument();
    });

    it('goes straight to the guide when every account is busy', async () => {
      const client = setup({
        accounts: [free({ id: 'busy' })],
        connections: [sampleConnection({ botId: 'other-bot', exchangeAccountId: 'busy' })],
      });
      renderPage(client, `${START}?exchange=binance`);

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('חשבון בורסה')).not.toBeInTheDocument();
    });

    it('tells the user, before they start, what the bot depends on and what becomes theirs', async () => {
      const client = setup({ accounts: [free()] });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      const notice = screen.getByRole('status');
      expect(notice).toHaveTextContent('הבוט פועל רק כל עוד האתר מחובר לתת-החשבון');
      expect(notice).toHaveTextContent('אם מנהל ישבית את האסטרטגיה, הבוט יופסק');
      expect(notice).toHaveTextContent('האתר לא מבצע עבורכם כניסות ויציאות מפוזיציות');
      expect(notice).toHaveTextContent('באחריותכם');
    });

    it('starts the bot on the chosen account and moves on to "my bots"', async () => {
      const client = setup({ accounts: [free()] });
      client.createConnection.mockResolvedValue(sampleConnection());
      renderPage(client, `${START}?exchange=binance`);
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
      const client = setup({ accounts: [free()] });
      client.createConnection.mockRejectedValue(new ApiError(409, 'ALREADY_CONNECTED_TO_BOT', 'x'));
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      await userEvent.selectOptions(screen.getByLabelText('חשבון בורסה'), 'החשבון שלי');
      await userEvent.click(screen.getByRole('button', { name: 'להתחיל לסחור' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('כבר יש לכם בוט על האסטרטגיה הזו');
    });
  });

  describe('the guide', () => {
    it('shows one step at a time, with where the user is in it', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=1`);

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      expect(screen.getByText('שלב 1 מתוך 3')).toBeInTheDocument();
      expect(screen.getByText('נכנסים להגדרות.')).toBeInTheDocument();
      expect(screen.queryByText('לוחצים על יצירה.')).not.toBeInTheDocument();
      expect(client.getGuide).toHaveBeenCalledWith('binance');
    });

    it('shows a screenshot from the address the client builds, with its description', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=1`);

      const image = await screen.findByRole('img', { name: 'מסך ההגדרות' });
      expect(image).toHaveAttribute('src', `https://api.test/api/guide-images/${IMAGE_ID}`);
    });

    it('says so, instead of a broken picture, when a screenshot cannot be loaded', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=1`);

      const image = await screen.findByRole('img', { name: 'מסך ההגדרות' });
      fireEvent.error(image);

      expect(await screen.findByText(/לא ניתן לטעון את התמונה: מסך ההגדרות/)).toBeInTheDocument();
    });

    it('shows text as text - markup an admin typed is displayed, never run', async () => {
      const text = '<img src=x onerror="alert(1)"> <b>bold</b>';
      const client = setup({
        steps: [{ id: 's1', title: 'שלב', blocks: [{ id: 'b1', type: 'paragraph', text }] }],
      });
      renderPage(client, `${START}?exchange=binance&step=1`);

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(document.querySelector('img[src="x"]')).toBeNull();
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('keeps line breaks in a paragraph', async () => {
      const client = setup({
        steps: [
          { id: 's1', title: 'שלב', blocks: [{ id: 'b1', type: 'paragraph', text: 'א\nב' }] },
        ],
      });
      renderPage(client, `${START}?exchange=binance&step=1`);

      await screen.findByRole('heading', { level: 2, name: 'שלב' });
      expect(document.querySelector('p.whitespace-pre-wrap')?.textContent).toBe(
        'א' + String.fromCharCode(10) + 'ב',
      );
    });

    it('moves forward and back, keeps its place in the address, and moves focus to the new step', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=1`);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: 'הבא' }));

      const second = await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' });
      expect(where()).toBe('?exchange=binance&step=2');
      expect(screen.getByText('שלב 2 מתוך 3')).toBeInTheDocument();
      await waitFor(() => expect(second).toHaveFocus());

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=1');
    });

    it('opens on the step named in the address', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=2`);

      expect(
        await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' }),
      ).toBeInTheDocument();
    });

    it("labels the last guide step's button as the way to the key", async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=2`);
      await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' });

      await userEvent.click(screen.getByRole('button', { name: 'להזנת המפתח' }));

      expect(where()).toBe('?exchange=binance&step=connect');
      expect(await screen.findByLabelText('מפתח API')).toBeInTheDocument();
      expect(screen.getByText('שלב 3 מתוך 3')).toBeInTheDocument();
    });

    it('lets someone who already has a key skip to entering it', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=1`);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: /יש לי כבר מפתח/ }));

      expect(await screen.findByLabelText('מפתח API')).toBeInTheDocument();
    });

    it('treats a step past the end as the last screen', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=99`);

      expect(await screen.findByLabelText('מפתח API')).toBeInTheDocument();
    });

    it.each(['0', '-1', 'abc', '1.5', '1000'])(
      'treats a step in the address that is not a screen (%s) as the first one',
      async (step) => {
        const client = setup();
        renderPage(client, `${START}?exchange=binance&step=${step}`);

        expect(
          await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
        ).toBeInTheDocument();
      },
    );

    it('goes back from the first step to the exchange choice', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance&step=1`);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'בחירת בורסה' }),
      ).toBeInTheDocument();
      expect(where()).toBe('');
    });

    it('goes back from the first step to the existing accounts when there are some', async () => {
      const client = setup({
        accounts: [sampleExchangeAccount({ id: 'acct-1', exchange: 'binance' })],
      });
      renderPage(client, `${START}?exchange=binance&step=1`);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      expect(await screen.findByLabelText('חשבון בורסה')).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance');
    });

    it('says so, but still lets the user enter a key they already have, when the guide cannot be loaded', async () => {
      const client = setup();
      client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      client.createExchangeAccount.mockResolvedValue(sampleExchangeAccount({ id: 'acct-new' }));
      client.createConnection.mockResolvedValue(sampleConnection());
      renderPage(client, `${START}?exchange=binance&step=1`);

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(await screen.findByText('my bots page')).toBeInTheDocument();
    });

    it('redirects to /verify-email when the guide reports an unverified email', async () => {
      const client = setup();
      client.getGuide.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderPage(client, `${START}?exchange=binance&step=1`);

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });

    describe('when nobody has written it yet', () => {
      it('says so and goes straight to entering the key, with no progress to show', async () => {
        const client = setup({ steps: [] });
        renderPage(client, `${START}?exchange=binance&step=1`);

        expect(await screen.findByText('המדריך לבורסה הזו עדיין לא נכתב.')).toBeInTheDocument();
        expect(screen.getByLabelText('מפתח API')).toBeInTheDocument();
        expect(screen.queryByText(/שלב \d+ מתוך/)).not.toBeInTheDocument();
      });
    });
  });

  describe('connecting a new sub-account', () => {
    const gotoKey = async (client: ReturnType<typeof setup>) => {
      renderPage(client, `${START}?exchange=binance&step=connect`);
      await screen.findByLabelText('מפתח API');
    };

    it('saves the account on the chosen exchange, then starts the bot on it', async () => {
      const client = setup();
      client.createExchangeAccount.mockResolvedValue(sampleExchangeAccount({ id: 'acct-new' }));
      client.createConnection.mockResolvedValue(sampleConnection());
      await gotoKey(client);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(client.createExchangeAccount).toHaveBeenCalledWith({
        exchange: 'binance',
        label: 'חשבון בוט BTC',
        subAccountRef: 'sub-1',
        apiKey: 'a-valid-looking-key',
        apiSecret: 'a-valid-looking-secret',
      });
      expect(client.createConnection).toHaveBeenCalledWith({
        botId: 'bot-1',
        exchangeAccountId: 'acct-new',
      });
      expect(await screen.findByText('my bots page')).toBeInTheDocument();
    });

    it('has no exchange picker - the exchange was already chosen', async () => {
      const client = setup();
      await gotoKey(client);
      expect(screen.queryByLabelText('בורסה')).not.toBeInTheDocument();
    });

    it('warns what the bot depends on, and requires a key without withdrawal permission', async () => {
      const client = setup();
      await gotoKey(client);

      expect(screen.getByRole('status')).toHaveTextContent('באחריותכם');
      expect(screen.getByText(/מפתח שמאפשר משיכת כספים יידחה/)).toBeInTheDocument();
    });

    it('starts nothing when the exchange rejects the key', async () => {
      const client = setup();
      client.createExchangeAccount.mockRejectedValue(
        new ApiError(422, 'WITHDRAWAL_PERMISSION_DETECTED', 'x'),
      );
      await gotoKey(client);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('המפתח מאפשר משיכת כספים');
      expect(client.createConnection).not.toHaveBeenCalled();
      expect(screen.queryByText('my bots page')).not.toBeInTheDocument();
    });

    it('keeps the saved account and retries only the start when starting fails', async () => {
      const client = setup();
      client.createExchangeAccount.mockResolvedValue(sampleExchangeAccount({ id: 'acct-new' }));
      client.createConnection
        .mockRejectedValueOnce(new ApiError(409, 'BOT_NOT_ACTIVE', 'x'))
        .mockResolvedValueOnce(sampleConnection());
      await gotoKey(client);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('האסטרטגיה אינה פעילה');
      expect(screen.getByText('החשבון נשמר.')).toBeInTheDocument();
      // The key form is gone: nothing to retype, nothing that could save the account twice.
      expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'לחשבונות שלי' })).toHaveAttribute(
        'href',
        '/exchange-accounts',
      );

      await userEvent.click(screen.getByRole('button', { name: 'ניסיון חוזר' }));

      expect(await screen.findByText('my bots page')).toBeInTheDocument();
      expect(client.createExchangeAccount).toHaveBeenCalledTimes(1);
      expect(client.createConnection).toHaveBeenCalledTimes(2);
      expect(client.createConnection).toHaveBeenLastCalledWith({
        botId: 'bot-1',
        exchangeAccountId: 'acct-new',
      });
    });

    it('puts focus on the result when the form is replaced by it', async () => {
      const client = setup();
      client.createExchangeAccount.mockResolvedValue(sampleExchangeAccount({ id: 'acct-new' }));
      client.createConnection.mockRejectedValue(new ApiError(409, 'BOT_NOT_ACTIVE', 'x'));
      await gotoKey(client);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      const saved = (await screen.findByText('החשבון נשמר.')).closest('[tabindex="-1"]');
      expect(saved).not.toBeNull();
      await waitFor(() => expect(saved).toHaveFocus());
    });

    it('goes back from the key to the last guide step', async () => {
      const client = setup();
      await gotoKey(client);

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' }),
      ).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=2');
    });
  });
});
