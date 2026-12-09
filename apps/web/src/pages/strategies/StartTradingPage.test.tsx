import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { describe, expect, it } from 'vitest';
import type { GuideStep } from '@app/shared';
import { ApiError } from '../../api/http.js';
import {
  createFakeBotsClient,
  sampleCatalogBot,
  sampleConnection,
  sampleGuide,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StartTradingPage } from './StartTradingPage.js';
import { waitForLoaded } from '../../test/loading.js';

const START = '/strategies/bot-1/start';
const IMAGE_ID = 'a'.repeat(24);

/** Shows where the flow currently is, so a test can assert the URL it keeps its place in. */
const Where = () => {
  const { search } = useLocation();
  return <p data-testid="where">{search}</p>;
};

/** Moves the same page instance to the start path of another strategy, as a change of the address would. */
const GoToOther = () => {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => void navigate('/strategies/bot-2/start?exchange=binance&step=1')}
    >
      to another strategy
    </button>
  );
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
      <Route path="/bots" element={<p>my bots page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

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

/** A client whose strategy runs on Binance, with the given bots the user already has and guide. */
const setup = ({
  connections = [],
  steps = twoSteps,
  botOverrides = {},
}: {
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
  client.listConnections.mockResolvedValue(connections);
  client.getGuide.mockResolvedValue(sampleGuide({ version: steps.length > 0 ? 1 : 0, steps }));
  return client;
};

const fillKeyForm = async () => {
  await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
  await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'sub-1');
  await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
  await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
  await userEvent.click(screen.getByRole('checkbox'));
};

const where = () => screen.getByTestId('where').textContent;

const MANUAL = /^מסחר ידני/;
const AUTO = /^מסחר אוטומטי/;

/** The flow after the exchange begins with the mode: a test about what comes after it chooses one, and presses "הבא", first. */
const chooseMode = async (name: RegExp = MANUAL) => {
  await userEvent.click(await screen.findByRole('radio', { name }));
};
const pastMode = async (name: RegExp = MANUAL) => {
  await chooseMode(name);
  await userEvent.click(screen.getByRole('button', { name: 'הבא' }));
};
/** From the exchange to the first screen after the mode: the first step of the guide, or the key when there is no guide. */
const openFlow = async (client: ReturnType<typeof setup>, mode: RegExp = MANUAL) => {
  renderPage(client, `${START}?exchange=binance`);
  await pastMode(mode);
};
/** To the key's screen, by the last dot ("I already have a key"). */
const openKey = async (client: ReturnType<typeof setup>, mode: RegExp = MANUAL) => {
  await openFlow(client, mode);
  await userEvent.click(await screen.findByRole('button', { name: /חיבור המפתח/ }));
  await screen.findByLabelText('מפתח API');
};

describe('StartTradingPage', () => {
  describe('before the flow', () => {
    it('shows a spinner, then which strategy the user is starting', async () => {
      const client = setup();
      renderPage(client);

      expect(screen.getByRole('status')).toBeInTheDocument();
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

    it('offers nothing to start for a strategy that is not active', async () => {
      const client = setup({ botOverrides: { status: 'paused' } });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      expect(
        screen.getByText('האסטרטגיה אינה פעילה כרגע, ולכן אי אפשר להתחיל לסחור בה.'),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'בחירת בורסה' })).not.toBeInTheDocument();
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      expect(client.getGuide).not.toHaveBeenCalled();
    });

    it('points to "my bots" instead of the flow when the user already runs this strategy', async () => {
      const client = setup({ connections: [sampleConnection({ botId: 'bot-1' })] });
      renderPage(client, `${START}?exchange=binance`);
      await waitForLoaded();

      expect(screen.getByText(/כבר יש לך בוט על האסטרטגיה הזו/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'לבוטים שלי' })).toHaveAttribute('href', '/bots');
      expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
      expect(client.getGuide).not.toHaveBeenCalled();
    });
  });

  it('still offers the flow when the user runs only other strategies', async () => {
    const client = setup({ connections: [sampleConnection({ botId: 'other-bot' })] });
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 2, name: 'בחירת בורסה' })).toBeInTheDocument();
    expect(screen.queryByText(/כבר יש לך בוט על האסטרטגיה הזו/)).not.toBeInTheDocument();
  });

  it('never asks for the exchange accounts: a sub-account is only ever started together with its bot', async () => {
    const client = setup();
    renderPage(client);
    await waitForLoaded();

    expect(client.getBot).toHaveBeenCalledWith('bot-1');
    expect(client.listConnections).toHaveBeenCalledTimes(1);
  });

  describe('choosing an exchange', () => {
    it('lists every exchange, and lets the user pick one the strategy and the site both support', async () => {
      const client = setup();
      renderPage(client);
      await waitForLoaded();

      expect(screen.getByRole('button', { name: 'Binance' })).toBeEnabled();
      // Modelled, but the site has no connection to it yet.
      const bybit = screen.getByRole('button', { name: /Bybit/ });
      expect(bybit).toHaveAttribute('aria-disabled', 'true');
      expect(bybit).toHaveTextContent('בקרוב');

      await userEvent.click(screen.getByRole('button', { name: 'Binance' }));

      // The step after the exchange is the mode, and the address says so.
      expect(
        await screen.findByRole('heading', { level: 2, name: 'מצב המסחר' }),
      ).toBeInTheDocument();
      await waitFor(() => expect(where()).toBe('?exchange=binance&step=mode'));
    });

    it('moves focus to the new screen, so the pressed button vanishing does not strand the user', async () => {
      const client = setup();
      renderPage(client);
      await waitForLoaded();
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2, name: 'בחירת בורסה' })).toHaveFocus(),
      );

      await userEvent.click(screen.getByRole('button', { name: 'Binance' }));

      const modeHeading = await screen.findByRole('heading', { level: 2, name: 'מצב המסחר' });
      await waitFor(() => expect(modeHeading).toHaveFocus());

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      const pickerHeading = await screen.findByRole('heading', { level: 2, name: 'בחירת בורסה' });
      await waitFor(() => expect(pickerHeading).toHaveFocus());
    });

    it('does not offer an exchange the strategy does not run on, and says why', async () => {
      const client = setup({ botOverrides: { supportedExchanges: ['bybit'] } });
      renderPage(client);
      await waitForLoaded();

      const binance = screen.getByRole('button', { name: /Binance/ });
      expect(binance).toHaveAttribute('aria-disabled', 'true');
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

  describe('the step "מצב המסחר" (docs/design/data-pages.md, rule 28)', () => {
    it('is a decision about money with nothing chosen: two cards in one group, each saying what it does and what it costs', async () => {
      renderPage(setup(), `${START}?exchange=binance`);

      const group = await screen.findByRole('group', { name: 'איך הבוט יסחר?' });
      const radios = within(group).getAllByRole('radio');
      expect(radios).toHaveLength(2);
      expect(radios.some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
      expect(radios.every((radio) => radio.getAttribute('name') === 'mode')).toBe(true);
      // Each card is NAMED by its title and DESCRIBED by what it does and what it costs.
      expect(radios[0]).toHaveAccessibleName('מסחר אוטומטי');
      expect(radios[0]).toHaveAccessibleDescription(/בלי שתאשרו.*100%/);
      expect(radios[1]).toHaveAccessibleName('מסחר ידני');
      expect(radios[1]).toHaveAccessibleDescription(/כהצעה.*הפוזיציה נשארת פתוחה/);
      // Said where the person decides: a proposal that waits is not sent by mail.
      expect(screen.getByText(/אין מייל על הצעה שממתינה/)).toBeInTheDocument();
    });

    it('refuses "הבא" with no choice: the error is under the group, tied to the cards, and the focus is on the first', async () => {
      renderPage(setup(), `${START}?exchange=binance`);
      await screen.findByRole('radio', { name: MANUAL });

      await userEvent.click(screen.getByRole('button', { name: 'הבא' }));

      const first = screen.getAllByRole('radio')[0]!;
      expect(first).toHaveFocus();
      expect(first).toHaveAttribute('aria-invalid', 'true');
      expect(first).toHaveAccessibleDescription(/^יש לבחור מצב מסחר כדי להמשיך/);
      expect(screen.getByRole('heading', { level: 2, name: 'מצב המסחר' })).toBeInTheDocument();
      await waitFor(() => expect(where()).toBe('?exchange=binance&step=mode'));
    });

    it('takes the error back once a card is chosen, and does not move on by itself', async () => {
      renderPage(setup(), `${START}?exchange=binance`);
      await screen.findByRole('radio', { name: MANUAL });
      await userEvent.click(screen.getByRole('button', { name: 'הבא' }));

      await userEvent.click(screen.getByRole('radio', { name: AUTO }));

      expect(screen.getByRole('radio', { name: AUTO })).toBeChecked();
      expect(screen.getByRole('radio', { name: AUTO })).not.toHaveAttribute('aria-invalid');
      expect(screen.queryByText('יש לבחור מצב מסחר כדי להמשיך')).not.toBeInTheDocument();
      // Choosing is not leaving: the person presses "הבא" when they are ready.
      expect(screen.getByRole('heading', { level: 2, name: 'מצב המסחר' })).toBeInTheDocument();
      await waitFor(() => expect(where()).toBe('?exchange=binance&step=mode'));
    });

    it('goes on to the first step of the guide once a mode is chosen', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance`);

      await pastMode();

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=1');
      expect(screen.getByText('שלב 3 מתוך 5 · פתיחת תת-חשבון')).toBeInTheDocument();
    });

    it('goes straight to the key when nobody has written the guide', async () => {
      const client = setup({ steps: [] });
      renderPage(client, `${START}?exchange=binance`);

      await pastMode();

      expect(await screen.findByLabelText('מפתח API')).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=connect');
      expect(screen.getByText('שלב 3 מתוך 3 · חיבור המפתח')).toBeInTheDocument();
    });

    it('locks the dots after it until a mode is chosen, saying why in their names, and unlocks them at the choice', async () => {
      renderPage(setup(), `${START}?exchange=binance`);
      await screen.findByRole('radio', { name: MANUAL });
      const line = screen.getByRole('navigation', { name: 'שלבי הדרך לתת-חשבון מחובר' });
      const dots = () => [...line.querySelectorAll('button')];

      expect(dots().map((dot) => dot.getAttribute('aria-label'))).toEqual([
        'שלב 1 מתוך 5: בחירת בורסה',
        'שלב 2 מתוך 5: מצב המסחר',
        'שלב 3 מתוך 5: פתיחת תת-חשבון (צריך לבחור קודם מצב מסחר)',
        'שלב 4 מתוך 5: יצירת מפתח (צריך לבחור קודם מצב מסחר)',
        'שלב 5 מתוך 5: חיבור המפתח (צריך לבחור קודם מצב מסחר)',
      ]);
      expect(dots().map((dot) => dot.hasAttribute('aria-disabled'))).toEqual([
        false,
        false,
        true,
        true,
        true,
      ]);
      // A locked dot does nothing, and the keyboard still reaches it.
      await userEvent.click(dots()[4]!);
      await waitFor(() => expect(where()).toBe('?exchange=binance&step=mode'));

      await chooseMode();

      expect(dots().every((dot) => !dot.hasAttribute('aria-disabled'))).toBe(true);
      expect(dots()[4]).toHaveAttribute('aria-label', 'שלב 5 מתוך 5: חיבור המפתח');
    });

    it.each(['connect', '1', '2', '99', 'abc'])(
      'is where a link to a later step (step=%s) lands while no mode is chosen: the choice is never in the address, so a refresh cannot skip it',
      async (step) => {
        const client = setup();
        renderPage(client, `${START}?exchange=binance&step=${step}`);

        expect(
          await screen.findByRole('heading', { level: 2, name: 'מצב המסחר' }),
        ).toBeInTheDocument();
        expect(screen.queryByLabelText('מפתח API')).not.toBeInTheDocument();
        expect(screen.queryByText('נכנסים להגדרות.')).not.toBeInTheDocument();
        // The address is brought back to what the person sees, without a new entry in the history.
        await waitFor(() => expect(where()).toBe('?exchange=binance&step=mode'));
      },
    );

    it('remembers the choice when the person goes back to it from the guide', async () => {
      const client = setup();
      renderPage(client, `${START}?exchange=binance`);
      await pastMode(AUTO);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      expect(await screen.findByRole('radio', { name: AUTO })).toBeChecked();
      expect(where()).toBe('?exchange=binance&step=mode');
    });

    it('never takes a mode chosen for one strategy as the choice for another', async () => {
      const client = setup();
      renderApp(
        <Routes>
          <Route
            path="/strategies/:id/start"
            element={
              <>
                <StartTradingPage />
                <Where />
                <GoToOther />
              </>
            }
          />
        </Routes>,
        { route: `${START}?exchange=binance`, botsClient: client },
      );
      await pastMode(AUTO);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: 'to another strategy' }));

      // The same page instance now shows the other strategy: its mode step is asked, with nothing chosen.
      await waitFor(() => expect(client.getBot).toHaveBeenCalledWith('bot-2'));
      expect(await screen.findByRole('radio', { name: AUTO })).not.toBeChecked();
      expect(screen.getByRole('heading', { level: 2, name: 'מצב המסחר' })).toBeInTheDocument();
    });

    it('is not on the path that moves a bot to another account: that bot keeps its mode', async () => {
      // The page of the move has its own tests (SwitchAccountPage); here the start page is the only one with a mode screen.
      renderPage(setup(), `${START}?exchange=binance`);
      await screen.findByRole('radio', { name: MANUAL });
      expect(screen.getAllByRole('radio')).toHaveLength(2);
    });
  });

  describe('the start notice', () => {
    it('tells the user, before they start, what the bot depends on and what becomes theirs', async () => {
      const client = setup();
      await openKey(client);

      const notice = screen.getByRole('note');
      expect(notice).toHaveTextContent('הבוט פועל רק כל עוד האתר מחובר לתת-החשבון');
      expect(notice).toHaveTextContent('אם מנהל ישבית את האסטרטגיה, הבוט יופסק');
      expect(notice).toHaveTextContent('האתר לא מבצע עבורכם כניסות ויציאות מפוזיציות');
      expect(notice).toHaveTextContent('באחריותכם');
    });
  });

  describe('the guide', () => {
    it('shows one step at a time, with where the user is in it', async () => {
      const client = setup();
      await openFlow(client);

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      // The line of dots counts the choice of the exchange and the mode as the first two steps: the guide's first screen is the third of five.
      expect(screen.getByText('שלב 3 מתוך 5 · פתיחת תת-חשבון')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /שלב 3 מתוך 5/ })).toHaveAttribute(
        'aria-current',
        'step',
      );
      expect(screen.getByText('נכנסים להגדרות.')).toBeInTheDocument();
      expect(screen.queryByText('לוחצים על יצירה.')).not.toBeInTheDocument();
      expect(client.getGuide).toHaveBeenCalledWith('binance');
    });

    it('shows a screenshot from the address the client builds, with its description', async () => {
      const client = setup();
      await openFlow(client);

      const image = await screen.findByRole('img', { name: 'מסך ההגדרות' });
      expect(image).toHaveAttribute('src', `https://api.test/api/guide-images/${IMAGE_ID}`);
    });

    it('says so, instead of a broken picture, when a screenshot cannot be loaded', async () => {
      const client = setup();
      await openFlow(client);

      const image = await screen.findByRole('img', { name: 'מסך ההגדרות' });
      fireEvent.error(image);

      expect(await screen.findByText(/לא ניתן לטעון את התמונה: מסך ההגדרות/)).toBeInTheDocument();
    });

    it('shows text as text - markup an admin typed is displayed, never run', async () => {
      const text = '<img src=x onerror="alert(1)"> <b>bold</b>';
      const client = setup({
        steps: [{ id: 's1', title: 'שלב', blocks: [{ id: 'b1', type: 'paragraph', text }] }],
      });
      await openFlow(client);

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
      await openFlow(client);

      await screen.findByRole('heading', { level: 2, name: 'שלב' });
      expect(document.querySelector('p.whitespace-pre-wrap')?.textContent).toBe(
        'א' + String.fromCharCode(10) + 'ב',
      );
    });

    it('moves forward and back, keeps its place in the address, and moves focus to the new step', async () => {
      const client = setup();
      await openFlow(client);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: 'הבא' }));

      const second = await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' });
      expect(where()).toBe('?exchange=binance&step=2');
      expect(screen.getByText('שלב 4 מתוך 5 · יצירת מפתח')).toBeInTheDocument();
      await waitFor(() => expect(second).toHaveFocus());

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=1');
    });

    it('opens on the step a dot names', async () => {
      const client = setup();
      await openFlow(client);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: /יצירת מפתח/ }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' }),
      ).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=2');
    });

    it("labels the last guide step's button as the way to the key", async () => {
      const client = setup();
      await openFlow(client);
      await userEvent.click(await screen.findByRole('button', { name: /יצירת מפתח/ }));
      await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' });

      await userEvent.click(screen.getByRole('button', { name: 'להזנת המפתח' }));

      expect(where()).toBe('?exchange=binance&step=connect');
      expect(await screen.findByLabelText('מפתח API')).toBeInTheDocument();
      expect(screen.getByText('שלב 5 מתוך 5 · חיבור המפתח')).toBeInTheDocument();
    });

    it('lets someone who already has a key skip to entering it', async () => {
      const client = setup();
      await openFlow(client);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      // "I already have a key" is a press on the last dot: the link that said so is gone.
      expect(screen.queryByText(/יש לי כבר מפתח/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /שלב 5 מתוך 5/ }));

      expect(await screen.findByLabelText('מפתח API')).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=connect');
    });

    it('goes back from the first step to the mode, and from the mode to the exchange choice', async () => {
      const client = setup();
      await openFlow(client);
      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));
      expect(
        await screen.findByRole('heading', { level: 2, name: 'מצב המסחר' }),
      ).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=mode');

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));
      expect(
        await screen.findByRole('heading', { level: 2, name: 'בחירת בורסה' }),
      ).toBeInTheDocument();
      expect(where()).toBe('');
    });

    it('says so, but still lets the user enter a key they already have, when the guide cannot be loaded', async () => {
      const client = setup();
      client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      client.createConnection.mockResolvedValue(sampleConnection());
      renderPage(client, `${START}?exchange=binance`);

      await pastMode();

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(await screen.findByText('my bots page')).toBeInTheDocument();
    });

    it('does not say the guide failed on the mode step, which has nothing to do with it', async () => {
      const client = setup();
      client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderPage(client, `${START}?exchange=binance`);

      await screen.findByRole('radio', { name: MANUAL });

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('redirects to /verify-email when the guide reports an unverified email', async () => {
      const client = setup();
      client.getGuide.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderPage(client, `${START}?exchange=binance&step=1`);

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });

    describe('when nobody has written it yet', () => {
      it('says so and goes straight to entering the key, with a line of three dots: the exchange, the mode and the key', async () => {
        const client = setup({ steps: [] });
        renderPage(client, `${START}?exchange=binance`);

        await pastMode();

        expect(await screen.findByText('המדריך לבורסה הזו עדיין לא נכתב.')).toBeInTheDocument();
        expect(screen.getByLabelText('מפתח API')).toBeInTheDocument();
        expect(screen.getByText('שלב 3 מתוך 3 · חיבור המפתח')).toBeInTheDocument();
      });
    });
  });

  describe('starting the bot with a new sub-account', () => {
    it('sends the strategy, the mode and the sub-account together, in one request, then moves on to "my bots"', async () => {
      const client = setup();
      client.createConnection.mockResolvedValue(sampleConnection());
      await openKey(client);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(client.createConnection).toHaveBeenCalledTimes(1);
      expect(client.createConnection).toHaveBeenCalledWith({
        botId: 'bot-1',
        exchange: 'binance',
        mode: 'manual',
        label: 'חשבון בוט BTC',
        subAccountRef: 'sub-1',
        apiKey: 'a-valid-looking-key',
        apiSecret: 'a-valid-looking-secret',
        riskAccepted: CURRENT_LEGAL_VERSIONS.risk,
      });
      expect(await screen.findByText('my bots page')).toBeInTheDocument();
    });

    it('starts the bot automatic when that was the choice, and with no password: the proof is asked of a bot that already exists', async () => {
      const client = setup();
      client.createConnection.mockResolvedValue(sampleConnection());
      await openKey(client, AUTO);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(client.createConnection).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'auto' }),
      );
      expect(client.createConnection.mock.calls[0]?.[0]).not.toHaveProperty('currentPassword');
      expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    });

    it('has no exchange picker - the exchange was already chosen', async () => {
      const client = setup();
      await openKey(client);
      expect(screen.queryByLabelText('בורסה')).not.toBeInTheDocument();
    });

    it('warns what the bot depends on, and requires a key without withdrawal permission', async () => {
      const client = setup();
      await openKey(client);

      expect(screen.getByRole('note')).toHaveTextContent('באחריותכם');
      expect(screen.getByText(/מפתח שמאפשר משיכת כספים יידחה/)).toBeInTheDocument();
    });

    it('starts nothing when the exchange rejects the key, and lets the user fix it and try again', async () => {
      const client = setup();
      client.createConnection
        .mockRejectedValueOnce(new ApiError(422, 'WITHDRAWAL_PERMISSION_DETECTED', 'x'))
        .mockResolvedValueOnce(sampleConnection());
      await openKey(client);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('המפתח מאפשר משיכת כספים');
      expect(screen.queryByText('my bots page')).not.toBeInTheDocument();
      // Nothing was saved, so the form is still here with what was typed - no half-saved account.
      expect(screen.getByLabelText('מפתח API')).toHaveValue('a-valid-looking-key');

      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));
      expect(await screen.findByText('my bots page')).toBeInTheDocument();
      expect(client.createConnection).toHaveBeenCalledTimes(2);
    });

    it('says why the strategy cannot be started, and keeps the form', async () => {
      const client = setup();
      client.createConnection.mockRejectedValue(new ApiError(409, 'BOT_NOT_ACTIVE', 'x'));
      await openKey(client);

      await fillKeyForm();
      await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('האסטרטגיה אינה פעילה');
      expect(screen.getByLabelText('מפתח API')).toBeInTheDocument();
    });

    it('goes back from the key to the last guide step', async () => {
      const client = setup();
      await openKey(client);

      await userEvent.click(screen.getByRole('button', { name: 'הקודם' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' }),
      ).toBeInTheDocument();
      expect(where()).toBe('?exchange=binance&step=2');
    });
  });
});

/** What a page may carry, as the design has it (docs/design/trading.md, round 2): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('StartTradingPage - the new look (docs/design/trading.md, round 2)', () => {
  it('has a line of dots above the guide: the exchange, the mode, each step of the guide and the key, with a check on what is done', async () => {
    renderPage(setup(), `${START}?exchange=binance`);
    await pastMode();
    await userEvent.click(await screen.findByRole('button', { name: /יצירת מפתח/ }));
    await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' });

    const line = screen.getByRole('navigation', { name: 'שלבי הדרך לתת-חשבון מחובר' });
    const dots = [...line.querySelectorAll('button')];
    expect(dots.map((dot) => dot.getAttribute('aria-label'))).toEqual([
      'שלב 1 מתוך 5: בחירת בורסה',
      'שלב 2 מתוך 5: מצב המסחר',
      'שלב 3 מתוך 5: פתיחת תת-חשבון',
      'שלב 4 מתוך 5: יצירת מפתח',
      'שלב 5 מתוך 5: חיבור המפתח',
    ]);
    expect(dots[3]).toHaveAttribute('aria-current', 'step');
    // Done: the exchange, the mode and the first step; each has a check and not its number.
    expect(dots[0]?.querySelector('svg')).not.toBeNull();
    expect(dots[1]?.querySelector('svg')).not.toBeNull();
    expect(dots[2]?.querySelector('svg')).not.toBeNull();
    expect(dots[4]?.querySelector('svg')).toBeNull();
  });

  it('jumps from a dot, to the choice of the exchange as well, and keeps the address as the place', async () => {
    renderPage(setup(), `${START}?exchange=binance`);
    await pastMode();
    await userEvent.click(await screen.findByRole('button', { name: /יצירת מפתח/ }));
    await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' });

    await userEvent.click(screen.getByRole('button', { name: /שלב 3 מתוך 5/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' })).toBeVisible();
    expect(where()).toBe('?exchange=binance&step=1');

    await userEvent.click(screen.getByRole('button', { name: /שלב 2 מתוך 5/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'מצב המסחר' })).toBeVisible();
    expect(where()).toBe('?exchange=binance&step=mode');

    await userEvent.click(screen.getByRole('button', { name: /שלב 1 מתוך 5/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'בחירת בורסה' })).toBeVisible();
    expect(where()).toBe('');
  });

  it('has the orange "הבא" on the mode and on a step of the guide and the orange "חיבור והתחלת מסחר" on the key screen, one filled button each, and no character', async () => {
    renderPage(setup(), `${START}?exchange=binance`);
    await screen.findByRole('radio', { name: MANUAL });

    expect(filledOnes()).toEqual([screen.getByRole('button', { name: 'הבא' })]);
    expect(orOf()).toBeNull();

    await pastMode();
    await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });

    expect(filledOnes()).toEqual([screen.getByRole('button', { name: 'הבא' })]);
    expect(orOf()).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /שלב 5 מתוך 5/ }));
    await screen.findByLabelText('מפתח API');

    expect(filledOnes()).toEqual([screen.getByRole('button', { name: 'חיבור והתחלת מסחר' })]);
    expect(orOf()).toBeNull();
  });

  it('holds the line of dots and the way back while the bot is being started, so a refusal is not lost with the form', async () => {
    const client = setup();
    let refuse!: (error: unknown) => void;
    client.createConnection.mockReturnValue(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    await openKey(client);
    await fillKeyForm();
    await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

    const dot = screen.getByRole('button', { name: /שלב 2 מתוך 5/ });
    expect(dot).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'הקודם' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(dot);
    expect(where()).toBe('?exchange=binance&step=connect');
    refuse(new ApiError(500, 'INTERNAL_ERROR', 'x'));

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /שלב 2 מתוך 5/ })).not.toHaveAttribute(
        'aria-disabled',
      ),
    );
  });

  it('holds the key form while it sends with aria-disabled and read-only fields, never disabled', async () => {
    const client = setup();
    let finish!: () => void;
    client.createConnection.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(sampleConnection());
      }),
    );
    await openKey(client);
    await fillKeyForm();

    await userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

    expect(screen.getByLabelText('מפתח API')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(document.querySelector('main [disabled]')).toBeNull();
    finish();
  });
});
