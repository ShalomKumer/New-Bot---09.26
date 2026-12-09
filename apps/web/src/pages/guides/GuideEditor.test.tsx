import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { GUIDE_IMAGE_MAX_BYTES, GUIDE_LIMITS, type GuideStep } from '@app/shared';
import { ApiError } from '../../api/http.js';
import { expectAvailable, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleCatalogBot, sampleGuide } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { renderAppRoutes } from '../../test/renderAppRoutes.js';
import { createSessionBus } from '../../test/sessionBus.js';
import { StartTradingPage } from '../strategies/StartTradingPage.js';
import { GuideEditPage } from './GuideEditPage.js';

// The editor of the guide, one step at a time (docs/design/trading.md, round 4, "The guide editor"): the steps are closed cards, one opens for
// editing with its own save, a move and a deletion of a step are saved at once. Every behaviour of the editor that saved the whole guide at
// once is here too, made for the step that is open; the ones that are new are marked in their names.

const IMAGE_ID = 'a'.repeat(24);
const NEW_IMAGE_ID = 'c'.repeat(24);
const SECOND_NEW_IMAGE_ID = 'd'.repeat(24);

const steps = (): GuideStep[] => [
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

/** The API as it is: it keeps what it is sent, and answers with the next version. */
const echoSaves = (client: ReturnType<typeof createFakeBotsClient>) =>
  client.admin.saveGuide.mockImplementation(async (_exchange, input) =>
    sampleGuide({ version: input.expectedVersion + 1, steps: input.steps }),
  );

const setup = (guideSteps: GuideStep[] = steps()) => {
  const client = createFakeBotsClient();
  client.getBot.mockResolvedValue(
    sampleCatalogBot({ id: 'bot-1', supportedExchanges: ['binance'] }),
  );
  client.getGuide.mockResolvedValue(
    sampleGuide({ version: guideSteps.length > 0 ? 1 : 0, steps: guideSteps }),
  );
  echoSaves(client);
  return client;
};

const adminAuth = () => {
  const auth = createFakeAuthClient();
  auth.me.mockResolvedValue(
    sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
  );
  return auth;
};

/** Where the app is, for the pages the editor leaves to. */
const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
};

const TITLE = { level: 1, name: 'עריכת המדריך ל-Binance' } as const;

/** The guard knows who is signed in only once the session check is over. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 30));

/** The editor on its own page, as an operator with two-factor meets it: every step closed. */
const renderEditor = async (client = setup(), route = '/guides/binance/edit') => {
  renderApp(
    <Routes>
      <Route path="/guides/:exchange/edit" element={<GuideEditPage />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    { route, botsClient: client, client: adminAuth() },
  );
  await screen.findByRole('heading', TITLE);
  await screen.findByRole('button', { name: 'הוספת שלב' });
  await settled();
  return client;
};

/**
 * The flow begins with the mode, and the mode lives in the page's memory, so every way into the guide - and the way back from the editor,
 * which is a page of its own - passes the mode's step first.
 */
const chooseModeAndGoOn = async () => {
  await userEvent.click(await screen.findByRole('radio', { name: /^מסחר ידני/ }));
  await userEvent.click(screen.getByRole('button', { name: 'הבא' }));
};

/** The path that starts a bot, which holds the guide and the link to its editor: rendered, and taken past the mode's step. */
const renderFlow = async (client: ReturnType<typeof setup>, role: 'admin' | 'user') => {
  const auth = createFakeAuthClient();
  auth.me.mockResolvedValue(
    sampleUser({ role, emailVerified: true, twoFactorEnabled: role === 'admin' }),
  );
  renderApp(
    <Routes>
      <Route path="/strategies/:id/start" element={<StartTradingPage />} />
      <Route path="/guides/:exchange/edit" element={<GuideEditPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/strategies/bot-1/start?exchange=binance', botsClient: client, client: auth },
  );
  await chooseModeAndGoOn();
};

/** Opens the editor the way an operator does: from the guide itself, by the link to the editor's own page. */
const openFromGuide = async (client = setup()) => {
  await renderFlow(client, 'admin');
  await userEvent.click(await screen.findByRole('link', { name: /עריכת המדריך|כתיבת המדריך/ }));
  await screen.findByRole('heading', TITLE);
  await screen.findByRole('button', { name: 'הוספת שלב' });
  await settled();
  return client;
};

/** The note that stands in the page; the announcer, outside `main`, says the same words to a screen reader. */
const noteInPage = (text: string) => within(screen.getByRole('main')).getByText(text);
const announced = () => document.querySelector('[aria-live="polite"][aria-atomic="true"]');

const openStep = (stepNumber: number) =>
  userEvent.click(screen.getByRole('button', { name: `עריכת השלב (שלב ${stepNumber})` }));
const saveStep = () => userEvent.click(screen.getByRole('button', { name: 'שמירת השלב' }));
const cancelStep = () => userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
const png = () => new File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' });

/** The hidden picker of an open step: the buttons reach it, and the tests give it a file the way a dragged-in file would. */
const pickerOf = (stepNumber: number): HTMLInputElement => {
  const card = screen.getByRole('group', { name: `שלב ${stepNumber}` });
  return card.querySelector('input[type="file"]') as HTMLInputElement;
};

type Client = ReturnType<typeof setup>;
/** The steps that a write sent: the first by default. */
const sent = (client: Client, call = 0) => client.admin.saveGuide.mock.calls[call]![1].steps;
const sentVersion = (client: Client, call = 0) =>
  client.admin.saveGuide.mock.calls[call]![1].expectedVersion;

const IMAGE_ALT = 'תיאור התמונה, לקוראי מסך';

describe('GuideEditor', () => {
  describe('who sees it', () => {
    it('is offered to an admin, on the guide', async () => {
      await renderFlow(setup(), 'admin');
      expect(await screen.findByRole('link', { name: 'עריכת המדריך' })).toBeInTheDocument();
    });

    it('is never offered to a regular user, who never reaches the admin API', async () => {
      const client = setup();
      await renderFlow(client, 'user');

      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });
      expect(
        screen.queryByRole('link', { name: /עריכת המדריך|כתיבת המדריך/ }),
      ).not.toBeInTheDocument();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
      expect(client.admin.uploadGuideImage).not.toHaveBeenCalled();
    });

    it('is offered, beside the one of the whole guide, for the step on the screen: its page opens with only that step and comes back here', async () => {
      await renderFlow(setup(), 'admin');
      await userEvent.click(await screen.findByRole('button', { name: 'הבא' }));
      await screen.findByRole('heading', { level: 2, name: 'יצירת מפתח' });

      const link = screen.getByRole('link', { name: 'עריכת השלב' });
      const address = new URL(link.getAttribute('href') ?? '', 'https://site.test');
      expect(address.pathname).toBe('/guides/binance/edit');
      expect(address.searchParams.get('step')).toBe('s2');
      expect(address.searchParams.get('return')).toMatch(/^\/strategies\/bot-1\/start\?/);

      await userEvent.click(link);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'עריכת שלב 2 במדריך ל-Binance' }),
      ).toBeVisible();
      expect(await screen.findByLabelText('כותרת שלב 2')).toHaveValue('יצירת מפתח');
    });

    it('is not offered on a screen that is not a step of the guide (the key’s)', async () => {
      await renderFlow(setup(), 'admin');
      // The first screen after the mode is the first step of the guide; the key's screen is the one after the last.
      expect(await screen.findByRole('link', { name: 'עריכת השלב' })).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: 'הבא' }));
      await userEvent.click(await screen.findByRole('button', { name: 'להזנת המפתח' }));
      expect(await screen.findByRole('heading', { level: 2, name: 'חיבור המפתח' })).toBeVisible();
      expect(screen.queryByRole('link', { name: 'עריכת השלב' })).not.toBeInTheDocument();
    });

    it('is never offered to a regular user', async () => {
      await renderFlow(setup(), 'user');

      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });
      expect(screen.queryByRole('link', { name: 'עריכת השלב' })).not.toBeInTheDocument();
    });

    it('invites an admin to write a guide that does not exist yet', async () => {
      await renderFlow(setup([]), 'admin');
      expect(await screen.findByRole('link', { name: 'כתיבת המדריך' })).toBeInTheDocument();
    });
  });

  describe('the list of steps', () => {
    it('shows every step closed, with its title and what it holds, and no field to write in', async () => {
      await renderEditor();

      expect(
        screen.getByRole('heading', { level: 2, name: 'שלב 1: פתיחת תת-חשבון' }),
      ).toBeVisible();
      expect(screen.getByRole('heading', { level: 2, name: 'שלב 2: יצירת מפתח' })).toBeVisible();
      expect(screen.getByText('1 פסקה · 1 תמונה')).toBeVisible();
      expect(screen.getByText('1 פסקה · ללא תמונות')).toBeVisible();
      expect(screen.queryByLabelText('כותרת שלב 1')).not.toBeInTheDocument();
      expect(within(screen.getByRole('main')).queryAllByRole('textbox')).toHaveLength(0);
    });

    it('says that each step is saved on its own, and that a move or a deletion of a step is saved at once', async () => {
      await renderEditor();

      expect(
        screen.getByText('כל שלב נשמר לחוד, בלחיצה על השמירה שלו. הזזה ומחיקה של שלב נשמרות מיד.'),
      ).toBeVisible();
      // No single save for the whole guide any more.
      expect(screen.queryByRole('button', { name: 'שמירת המדריך' })).not.toBeInTheDocument();
    });

    it('makes a group of each step and not a landmark: a guide of thirty steps is not thirty regions to walk past', async () => {
      await renderEditor();

      expect(within(screen.getByRole('main')).queryAllByRole('region')).toHaveLength(0);
      expect(screen.getByRole('group', { name: 'שלב 1: פתיחת תת-חשבון' })).toBeVisible();
    });

    it('is a page with one h1 and the steps as a list, and the warning about secrets before anyone uploads one', async () => {
      await renderEditor();

      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(within(screen.getByRole('main')).getAllByRole('listitem')).toHaveLength(2);
      expect(screen.getByRole('status')).toHaveTextContent('הסתירו בו מפתחות API');
    });

    it('names every button so that the name contains the word that is seen on it (label in name, WCAG 2.5.3)', async () => {
      await renderEditor();
      await openStep(1);

      for (const button of within(screen.getByRole('main')).getAllByRole('button')) {
        const seen = button.textContent?.trim() ?? '';
        const name = button.getAttribute('aria-label');
        if (name !== null && seen !== '') expect(name, seen).toContain(seen);
      }
    });
  });

  describe('opening one step', () => {
    it('opens a step alone, with its fields ready to change and the focus on its title', async () => {
      await renderEditor();

      await openStep(1);

      const title = screen.getByLabelText('כותרת שלב 1');
      expect(title).toHaveValue('פתיחת תת-חשבון');
      expect(title).toHaveFocus();
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveValue('נכנסים להגדרות.');
      expect(screen.getByLabelText(`${IMAGE_ALT} (פריט 2 בשלב 1)`)).toHaveValue('מסך ההגדרות');
      expect(screen.getByRole('img', { name: 'מסך ההגדרות' })).toHaveAttribute(
        'src',
        `https://api.test/api/guide-images/${IMAGE_ID}`,
      );
      expect(screen.getByRole('group', { name: 'שלב 1' })).toBeVisible();
      // The other step is still closed.
      expect(screen.queryByLabelText('כותרת שלב 2')).not.toBeInTheDocument();
    });

    it('holds the other steps while one is open, and writes the reason beside them and tied to them', async () => {
      await renderEditor();
      await openStep(1);

      const reason = 'שלב 1 פתוח לעריכה. כדי לערוך שלב אחר, שמרו או בטלו אותו.';
      expect(noteInPage(reason)).toBeVisible();
      for (const name of [
        'עריכת השלב (שלב 2)',
        'הזזת שלב 2 למעלה',
        'מחיקת השלב (שלב 2)',
        'הוספת שלב',
      ]) {
        const button = screen.getByRole('button', { name });
        expectUnavailable(button);
        expect(button).toHaveAccessibleDescription(reason);
      }
      expect(document.querySelector('main [disabled]')).toBeNull();
    });

    it('does nothing when another step is pressed while one is open', async () => {
      await renderEditor();
      await openStep(1);

      await userEvent.click(screen.getByRole('button', { name: 'עריכת השלב (שלב 2)' }));

      expect(screen.queryByLabelText('כותרת שלב 2')).not.toBeInTheDocument();
      expect(screen.getByLabelText('כותרת שלב 1')).toBeInTheDocument();
    });

    it('opens a new step after the last one, with the focus on its title, and writes nothing until it is saved', async () => {
      const client = await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));

      expect(screen.getByLabelText('כותרת שלב 3')).toHaveFocus();
      expect(announced()).toHaveTextContent('נפתח שלב חדש, שלב 3.');
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });
  });

  describe('editing the open step', () => {
    it('saves an edited paragraph and title: the saved guide with only that step replaced, against the version it was based on', async () => {
      const client = await renderEditor();
      const edited = steps();
      edited[0]!.title = 'פתיחת תת-חשבון חדש';
      edited[0]!.blocks[0] = { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות החשבון.' };

      await openStep(1);
      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'פתיחת תת-חשבון חדש');
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await userEvent.type(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'), 'נכנסים להגדרות החשבון.');
      await saveStep();

      expect(client.admin.saveGuide).toHaveBeenCalledTimes(1);
      expect(client.admin.saveGuide).toHaveBeenCalledWith('binance', {
        expectedVersion: 1,
        steps: edited,
      });
      // Back to the list, on the page: the step is closed, shows what was saved, and the focus is on its edit button.
      expect(
        await screen.findByRole('heading', { level: 2, name: 'שלב 1: פתיחת תת-חשבון חדש' }),
      ).toBeVisible();
      expect(screen.queryByLabelText('כותרת שלב 1')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'עריכת השלב (שלב 1)' })).toHaveFocus();
      expect(announced()).toHaveTextContent('שלב 1 נשמר.');
      expect(screen.queryByTestId('where')).toBeNull();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('sends the next save against the version the last one left, with no reload in between (new)', async () => {
      const client = await renderEditor();

      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' א');
      await saveStep();
      await screen.findByRole('heading', { level: 2, name: 'שלב 1: פתיחת תת-חשבון א' });
      await openStep(2);
      await userEvent.type(screen.getByLabelText('כותרת שלב 2'), ' ב');
      await saveStep();

      expect(sentVersion(client, 0)).toBe(1);
      expect(sentVersion(client, 1)).toBe(2);
      // The second save carries the first one's step as it was saved, not as it was loaded.
      expect(sent(client, 1).map((step) => step.title)).toEqual([
        'פתיחת תת-חשבון א',
        'יצירת מפתח ב',
      ]);
    });

    it('removes a screenshot and only that screenshot, and a note stands where it was', async () => {
      const client = await renderEditor();
      await openStep(1);

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת התמונה (פריט 2 בשלב 1)' }));

      expect(screen.queryByRole('img', { name: 'מסך ההגדרות' })).not.toBeInTheDocument();
      expect(
        noteInPage('פריט 2 בשלב 1 הוסר מהטיוטה. השינוי יישמר רק עם שמירת השלב.'),
      ).toBeVisible();
      // Nothing was written by the removal itself.
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
      await saveStep();

      expect(sent(client)[0]!.blocks).toEqual([
        { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' },
      ]);
      expect(sent(client)[1]).toEqual(steps()[1]);
    });

    it('puts the focus on the item that took its place when one is removed', async () => {
      await renderEditor();
      await openStep(1);

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת הפסקה (פריט 1 בשלב 1)' }));

      expect(screen.getByLabelText(`${IMAGE_ALT} (פריט 1 בשלב 1)`)).toHaveFocus();
    });

    it('puts the focus on the item before it when the last one is removed', async () => {
      await renderEditor();
      await openStep(1);

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת התמונה (פריט 2 בשלב 1)' }));

      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveFocus();
    });

    it('puts the focus on the button that adds, when the last item of a step is removed', async () => {
      await renderEditor();
      await openStep(2);

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת הפסקה (פריט 1 בשלב 2)' }));

      const card = screen.getByRole('group', { name: 'שלב 2' });
      expect(within(card).getByRole('button', { name: 'הוספת פסקה' })).toHaveFocus();
    });

    it('changes the description of a screenshot', async () => {
      const client = await renderEditor();
      await openStep(1);

      const alt = screen.getByLabelText(`${IMAGE_ALT} (פריט 2 בשלב 1)`);
      await userEvent.clear(alt);
      await userEvent.type(alt, 'מסך ניהול המפתחות');
      await saveStep();

      expect(sent(client)[0]!.blocks[1]).toMatchObject({
        type: 'image',
        imageId: IMAGE_ID,
        alt: 'מסך ניהול המפתחות',
      });
    });

    it('adds a step with a paragraph, each with an id of its own, and puts the focus on the new title and then the new text', async () => {
      const client = await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));
      expect(screen.getByLabelText('כותרת שלב 3')).toHaveFocus();
      await userEvent.type(screen.getByLabelText('כותרת שלב 3'), 'שלב חדש');
      await userEvent.click(screen.getByRole('button', { name: 'הוספת פסקה' }));
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 3)')).toHaveFocus();
      await userEvent.type(screen.getByLabelText('פסקה (פריט 1 בשלב 3)'), 'טקסט חדש');
      await saveStep();

      expect(sent(client)).toHaveLength(3);
      expect(sent(client)[2]).toMatchObject({
        title: 'שלב חדש',
        blocks: [{ type: 'paragraph', text: 'טקסט חדש' }],
      });
      const ids = sent(client).flatMap((step) => [step.id, ...step.blocks.map((b) => b.id)]);
      expect(new Set(ids).size).toBe(ids.length);
      expect(
        await screen.findByRole('heading', { level: 2, name: 'שלב 3: שלב חדש' }),
      ).toBeVisible();
    });

    it('moves the items inside the open step, and cannot move past either end, and nothing is written for it', async () => {
      const client = await renderEditor();
      await openStep(1);

      expectUnavailable(screen.getByRole('button', { name: 'הזזת פריט 1 בשלב 1 למעלה' }));
      expectUnavailable(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 1 למטה' }));
      await userEvent.click(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 1 למעלה' }));

      expect(client.admin.saveGuide).not.toHaveBeenCalled();
      expect(announced()).toHaveTextContent('פריט 2 בשלב 1 הוזז, והוא עכשיו פריט 1.');
      // The focus stays on the button that was pressed, where it is now, even at the end of the list.
      const here = screen.getByRole('button', { name: 'הזזת פריט 1 בשלב 1 למעלה' });
      expect(here).toHaveFocus();
      expectUnavailable(here);
      await saveStep();
      expect(sent(client)[0]!.blocks.map((block) => block.id)).toEqual(['b2', 'b1']);
    });
  });

  describe('moving and deleting a step: written at once, one write at a time (new)', () => {
    it('moves a step, saves it at once against the version it was based on, and keeps the focus on the button that was pressed', async () => {
      const client = await renderEditor();

      expectUnavailable(screen.getByRole('button', { name: 'הזזת שלב 1 למעלה' }));
      expectUnavailable(screen.getByRole('button', { name: 'הזזת שלב 2 למטה' }));
      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));

      expect(client.admin.saveGuide).toHaveBeenCalledTimes(1);
      expect(sentVersion(client)).toBe(1);
      expect(sent(client).map((step) => step.id)).toEqual(['s2', 's1']);
      // The step is now the second and the last: its button cannot move it further, and it is still the one with the focus.
      const here = await screen.findByRole('button', { name: 'הזזת שלב 2 למטה' });
      expect(here).toHaveFocus();
      expectUnavailable(here);
      expect(document.querySelector('main [disabled]')).toBeNull();
      expect(screen.getByRole('heading', { level: 2, name: 'שלב 1: יצירת מפתח' })).toBeVisible();
      expect(announced()).toHaveTextContent('שלב 1 הוזז ונשמר, והוא עכשיו שלב 2.');
    });

    it('sends one write for a double press, and every control waits while it is on its way', async () => {
      const client = await renderEditor();
      let finish!: (guide: ReturnType<typeof sampleGuide>) => void;
      client.admin.saveGuide.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const button = screen.getByRole('button', { name: 'הזזת שלב 1 למטה' });

      // Both presses land before the page is drawn again, so neither sees the other: only the editor's own guard can drop the second.
      act(() => {
        button.click();
        button.click();
      });

      expect(client.admin.saveGuide).toHaveBeenCalledTimes(1);
      for (const name of [
        'הזזת שלב 1 למטה',
        'עריכת השלב (שלב 1)',
        'מחיקת השלב (שלב 2)',
        'הוספת שלב',
      ]) {
        expectUnavailable(screen.getByRole('button', { name }));
      }
      await act(async () => finish(sampleGuide({ version: 2, steps: [steps()[1]!, steps()[0]!] })));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'שלב 1: יצירת מפתח' }),
      ).toBeVisible();
      expectAvailable(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));
    });

    it('sends a second move against the version the first one left', async () => {
      const client = await renderEditor(
        setup([...steps(), { id: 's3', title: 'שלישי', blocks: [] }]),
      );

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));
      await screen.findByRole('heading', { level: 2, name: 'שלב 1: יצירת מפתח' });
      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 2 למטה' }));

      expect(sentVersion(client, 0)).toBe(1);
      expect(sentVersion(client, 1)).toBe(2);
      expect(sent(client, 1).map((step) => step.id)).toEqual(['s2', 's3', 's1']);
    });

    it('says so, and leaves the list as it was, when a move fails', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { level: 2, name: 'שלב 1: פתיחת תת-חשבון' }),
      ).toBeVisible();
      expectAvailable(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));
    });

    it('asks before deleting a step, with "ביטול" first and focused, and sends nothing when the answer is no', async () => {
      const client = await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת השלב (שלב 1)' }));

      const dialog = await screen.findByRole('alertdialog', { name: 'למחוק את שלב 1?' });
      expect(within(dialog).getByText(/השלב והתמונות שבו יוסרו מהמדריך מיד/)).toBeVisible();
      expect(within(dialog).getByRole('button', { name: 'ביטול' })).toHaveFocus();
      await userEvent.click(within(dialog).getByRole('button', { name: 'ביטול' }));

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('deletes the step that was asked about, at once, says so where it was, and puts the focus on the step that took its place', async () => {
      const client = await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת השלב (שלב 1)' }));
      await userEvent.click(await screen.findByRole('button', { name: 'מחיקת השלב' }));

      expect(sent(client).map((step) => step.id)).toEqual(['s2']);
      expect(sentVersion(client)).toBe(1);
      await waitFor(() => expect(noteInPage('שלב 1 נמחק מהמדריך.')).toBeVisible());
      expect(screen.getByRole('heading', { level: 2, name: 'שלב 1: יצירת מפתח' })).toHaveFocus();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('puts the focus on the button that adds a step when the last step is deleted', async () => {
      await renderEditor(setup([steps()[0]!]));

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת השלב (שלב 1)' }));
      await userEvent.click(await screen.findByRole('button', { name: 'מחיקת השלב' }));

      await waitFor(() => expect(noteInPage('שלב 1 נמחק מהמדריך.')).toBeVisible());
      expect(screen.getByRole('button', { name: 'הוספת שלב' })).toHaveFocus();
    });

    it('closes the question and says why when the deletion fails', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת השלב (שלב 1)' }));
      await userEvent.click(await screen.findByRole('button', { name: 'מחיקת השלב' }));

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(
        screen.getByRole('heading', { level: 2, name: 'שלב 1: פתיחת תת-חשבון' }),
      ).toBeVisible();
    });
  });

  describe('screenshots', () => {
    it('uploads a screenshot for this exchange and adds it to the end of the step, needing a description before saving', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockResolvedValue({
        id: NEW_IMAGE_ID,
        contentType: 'image/png',
        size: 3,
      });
      await openStep(2);
      const file = png();

      await userEvent.upload(pickerOf(2), file);

      expect(client.admin.uploadGuideImage).toHaveBeenCalledWith('binance', file);
      const newAlt = await screen.findByLabelText(`${IMAGE_ALT} (פריט 2 בשלב 2)`);
      expect(newAlt).toHaveValue('');
      // The new picture comes in with no description, and the focus goes to the field that asks for it.
      expect(newAlt).toHaveFocus();
      // Announced for screen readers, which would not notice the button label change.
      expect(screen.getByText('התמונה נוספה לשלב 2. יש להוסיף לה תיאור')).toBeInTheDocument();

      // No description yet: the editor says what to fix and sends nothing.
      await saveStep();
      expect(
        await screen.findByRole('link', { name: 'שלב 2, פריט 2: חסר תיאור לתמונה' }),
      ).toBeVisible();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();

      await userEvent.type(newAlt, 'מסך יצירת מפתח');
      await saveStep();

      expect(sent(client)[1]!.blocks[1]).toMatchObject({
        type: 'image',
        imageId: NEW_IMAGE_ID,
        alt: 'מסך יצירת מפתח',
      });
    });

    it('adds the picture right after the item whose button was pressed, not at the end (new)', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockResolvedValue({
        id: NEW_IMAGE_ID,
        contentType: 'image/png',
        size: 3,
      });
      await openStep(1);

      await userEvent.click(screen.getByRole('button', { name: 'הוספת תמונה אחרי פריט 1 בשלב 1' }));
      await userEvent.upload(pickerOf(1), png());

      // The new picture is item 2, between the paragraph and the picture that was item 2.
      const newAlt = await screen.findByLabelText(`${IMAGE_ALT} (פריט 2 בשלב 1)`);
      expect(newAlt).toHaveValue('');
      expect(newAlt).toHaveFocus();
      expect(screen.getByLabelText(`${IMAGE_ALT} (פריט 3 בשלב 1)`)).toHaveValue('מסך ההגדרות');
    });

    it('keeps several pictures in a row in the order they were added, each after the one before (new)', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage
        .mockResolvedValueOnce({ id: NEW_IMAGE_ID, contentType: 'image/png', size: 3 })
        .mockResolvedValueOnce({ id: SECOND_NEW_IMAGE_ID, contentType: 'image/png', size: 3 });
      await openStep(1);

      await userEvent.click(screen.getByRole('button', { name: 'הוספת תמונה אחרי פריט 1 בשלב 1' }));
      await userEvent.upload(pickerOf(1), png());
      const first = await screen.findByLabelText(`${IMAGE_ALT} (פריט 2 בשלב 1)`);
      await userEvent.type(first, 'ראשונה');
      await userEvent.click(screen.getByRole('button', { name: 'הוספת תמונה אחרי פריט 2 בשלב 1' }));
      await userEvent.upload(pickerOf(1), png());
      const second = await screen.findByLabelText(`${IMAGE_ALT} (פריט 3 בשלב 1)`);
      await userEvent.type(second, 'שנייה');
      await saveStep();

      expect(
        sent(client)[0]!.blocks.map((block) => (block.type === 'image' ? block.alt : 'פסקה')),
      ).toEqual(['פסקה', 'ראשונה', 'שנייה', 'מסך ההגדרות']);
      expect(
        sent(client)[0]!.blocks.map((block) => block.type === 'image' && block.imageId),
      ).toEqual([false, NEW_IMAGE_ID, SECOND_NEW_IMAGE_ID, IMAGE_ID]);
    });

    it('holds the step while the picture is sent: the button that was pressed says so and waits, and nothing else moves', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockReturnValue(new Promise(() => undefined));
      await openStep(1);

      await userEvent.click(screen.getByRole('button', { name: 'הוספת תמונה אחרי פריט 1 בשלב 1' }));
      await userEvent.upload(pickerOf(1), png());

      const sending = await screen.findByRole('button', { name: 'הוספת תמונה אחרי פריט 1 בשלב 1' });
      expect(sending).toHaveTextContent('מעלה תמונה...');
      expectUnavailable(sending);
      // The buttons that were not pressed do not claim to be sending.
      expect(screen.getByRole('button', { name: 'הוספת תמונה לשלב 1' })).toHaveTextContent(
        'הוספת תמונה',
      );
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveAttribute('readonly');
      expectUnavailable(screen.getByRole('button', { name: 'הזזת פריט 1 בשלב 1 למטה' }));
      expectUnavailable(screen.getByRole('button', { name: 'שמירת השלב' }));
      expect(document.querySelector('main [disabled]')).toBeNull();
    });

    it('holds the cancel of the step while a picture is on its way, so a closed step is never given a picture', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockReturnValue(new Promise(() => undefined));
      await openStep(1);
      await userEvent.upload(pickerOf(1), png());
      await screen.findByRole('button', { name: 'הוספת תמונה לשלב 1' });

      expectUnavailable(screen.getByRole('button', { name: 'ביטול' }));
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      expect(screen.getByLabelText('כותרת שלב 1')).toBeInTheDocument();
    });

    it('says so on the button at the end of the step when the picture is going there', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockReturnValue(new Promise(() => undefined));
      await openStep(1);

      await userEvent.upload(pickerOf(1), png());

      const sending = await screen.findByRole('button', { name: 'הוספת תמונה לשלב 1' });
      expect(sending).toHaveTextContent('מעלה תמונה...');
      expectUnavailable(sending);
      expect(
        screen.getByRole('button', { name: 'הוספת תמונה אחרי פריט 1 בשלב 1' }),
      ).toHaveTextContent('הוספת תמונה');
    });

    it('refuses a file that is not a PNG, JPEG or WebP before sending it anywhere', async () => {
      const client = await renderEditor();
      await openStep(1);
      // The input filters by `accept`; bypass that the way a dragged-in file would.
      const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
      await userEvent.upload(pickerOf(1), svg, { applyAccept: false });

      expect(await screen.findByRole('alert')).toHaveTextContent('PNG, JPEG');
      expect(client.admin.uploadGuideImage).not.toHaveBeenCalled();
    });

    it('refuses a file over the size limit before sending it anywhere', async () => {
      const client = await renderEditor();
      await openStep(1);
      const big = new File([new Uint8Array(GUIDE_IMAGE_MAX_BYTES + 1)], 'big.png', {
        type: 'image/png',
      });
      await userEvent.upload(pickerOf(1), big);

      expect(await screen.findByRole('alert')).toHaveTextContent('גדולה מדי');
      expect(client.admin.uploadGuideImage).not.toHaveBeenCalled();
    });

    it('shows why an upload failed and leaves the draft as it was', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockRejectedValue(
        new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'x'),
      );
      await openStep(1);

      await userEvent.upload(pickerOf(1), png());

      expect(await screen.findByRole('alert')).toHaveTextContent('PNG, JPEG');
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveValue('נכנסים להגדרות.');
      expect(screen.queryByLabelText(`${IMAGE_ALT} (פריט 3 בשלב 1)`)).not.toBeInTheDocument();
    });

    it('is reached by buttons that open the picker, and the picker itself is not a stop of its own', async () => {
      await renderEditor();
      await openStep(1);

      const picker = pickerOf(1);
      expect(picker).toHaveAttribute('tabindex', '-1');
      expect(picker).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByRole('button', { name: 'הוספת תמונה לשלב 1' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'הוספת תמונה אחרי פריט 2 בשלב 1' })).toBeVisible();
    });
  });

  describe('saving a step', () => {
    it('lists what is missing in the open step, and sends nothing', async () => {
      const client = await renderEditor();
      await openStep(1);
      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await saveStep();

      const summary = screen.getByRole('heading', { level: 2, name: 'יש לתקן לפני השמירה:' });
      const links = within(summary.parentElement as HTMLElement).getAllByRole('link');
      expect(links.map((link) => link.textContent)).toEqual([
        'שלב 1: חסרה כותרת',
        'שלב 1, פריט 1: הפסקה ריקה',
      ]);
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('numbers the problems of a step by the place it has in the guide, and a new step by the place it will have', async () => {
      await renderEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));
      await saveStep();

      expect(await screen.findByRole('link', { name: 'שלב 3: חסרה כותרת' })).toBeVisible();
    });

    it('marks each bad field where it is, with its words tied to it', async () => {
      await renderEditor();
      await openStep(1);
      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await saveStep();

      const title = screen.getByLabelText('כותרת שלב 1');
      const text = screen.getByLabelText('פסקה (פריט 1 בשלב 1)');
      expect(title).toBeInvalid();
      expect(title).toHaveAccessibleDescription('חסרה כותרת');
      expect(text).toBeInvalid();
      expect(text).toHaveAccessibleDescription('הפסקה ריקה');
      expect(screen.getByLabelText(`${IMAGE_ALT} (פריט 2 בשלב 1)`)).toBeValid();
    });

    it('puts the focus on the summary when a save is refused, and on the field when its link is pressed', async () => {
      await renderEditor();
      await openStep(1);
      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await saveStep();

      expect(screen.getByRole('heading', { name: 'יש לתקן לפני השמירה:' })).toHaveFocus();
      await userEvent.click(screen.getByRole('link', { name: 'שלב 1: חסרה כותרת' }));

      expect(screen.getByLabelText('כותרת שלב 1')).toHaveFocus();
    });

    it('takes a problem off the list and off its field as it is fixed, and the summary goes with the last', async () => {
      await renderEditor();
      await openStep(1);
      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await saveStep();
      expect(screen.getAllByRole('link', { name: /חסרה כותרת|הפסקה ריקה/ })).toHaveLength(2);

      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'כותרת');

      expect(screen.getAllByRole('link', { name: /חסרה כותרת|הפסקה ריקה/ })).toHaveLength(1);
      expect(screen.getByLabelText('כותרת שלב 1')).toBeValid();
      await userEvent.type(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'), 'טקסט');
      expect(screen.queryByRole('heading', { name: 'יש לתקן לפני השמירה:' })).toBeNull();
    });

    it('refuses a text that is longer than the API takes, and says so beside the field', async () => {
      const client = await renderEditor();
      await openStep(1);
      fireEvent.change(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'), {
        target: { value: 'ש'.repeat(GUIDE_LIMITS.paragraphMax + 1) },
      });
      await saveStep();

      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveAccessibleDescription(
        `הפסקה יכולה להכיל עד ${GUIDE_LIMITS.paragraphMax} תווים`,
      );
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('does not scold a picture that was added after a refused save, before it is written', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockResolvedValue({
        id: NEW_IMAGE_ID,
        contentType: 'image/png',
        size: 3,
      });
      await openStep(1);
      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await saveStep();
      expect(screen.getAllByRole('link', { name: /חסרה כותרת/ })).toHaveLength(1);

      await userEvent.upload(pickerOf(1), png());
      await screen.findByLabelText(`${IMAGE_ALT} (פריט 3 בשלב 1)`);

      expect(screen.getByLabelText(`${IMAGE_ALT} (פריט 3 בשלב 1)`)).toBeValid();
      expect(screen.getAllByRole('link', { name: /חסרה כותרת|חסר תיאור/ })).toHaveLength(1);
    });

    it('does not pull a person back out of where they went when a save that was in flight when they left comes back', async () => {
      const client = await renderEditor();
      let resolveSave!: (guide: ReturnType<typeof sampleGuide>) => void;
      client.admin.saveGuide.mockReturnValue(
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
      );
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await saveStep();
      await userEvent.click(screen.getByRole('link', { name: 'בוטים' }));
      await userEvent.click(await screen.findByRole('button', { name: 'ביטול השינויים' }));
      expect(await screen.findByTestId('where')).toHaveTextContent('/bots');

      await act(async () => resolveSave(sampleGuide({ version: 2 })));

      expect(screen.getByTestId('where')).toHaveTextContent('/bots');
    });

    it('tells the admin someone else saved first, holds the save, and offers the current version', async () => {
      const client = await openFromGuide();
      client.admin.saveGuide.mockRejectedValue(new ApiError(409, 'GUIDE_VERSION_CONFLICT', 'x'));
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await saveStep();

      expect(await screen.findByRole('alert')).toHaveTextContent('שונה בינתיים על ידי מישהו אחר');
      // Their work is still on screen until they choose to drop it, and a save now would only meet the same conflict.
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');
      expectUnavailable(screen.getByRole('button', { name: 'שמירת השלב' }));
      // The held save says why: the words of the alert above it are its description.
      expect(screen.getByRole('button', { name: 'שמירת השלב' })).toHaveAccessibleDescription(
        /שונה בינתיים על ידי מישהו אחר/,
      );

      client.getGuide.mockResolvedValue(
        sampleGuide({ version: 2, steps: [{ id: 's9', title: 'גרסה של מישהו אחר', blocks: [] }] }),
      );
      await userEvent.click(screen.getByRole('button', { name: 'טעינת הגרסה העדכנית' }));

      // The editor opens again on what is saved now: the guide was read for the flow, for the editor, and again here.
      expect(
        await screen.findByRole('heading', { level: 2, name: 'שלב 1: גרסה של מישהו אחר' }),
      ).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(client.getGuide).toHaveBeenCalledTimes(3);
    });

    it('offers the current version too when a move meets the conflict', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(409, 'GUIDE_VERSION_CONFLICT', 'x'));

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));

      expect(await screen.findByRole('button', { name: 'טעינת הגרסה העדכנית' })).toBeVisible();
    });

    it('keeps the draft and says so when the save fails for any other reason', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await saveStep();

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'טעינת הגרסה העדכנית' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');
      expectAvailable(screen.getByRole('button', { name: 'שמירת השלב' }));
    });

    it('writes a first guide against version 0', async () => {
      const client = setup([]);
      await renderFlow(client, 'admin');
      await userEvent.click(await screen.findByRole('link', { name: 'כתיבת המדריך' }));

      await userEvent.click(await screen.findByRole('button', { name: 'הוספת שלב' }));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'שלב ראשון');
      await saveStep();

      expect(client.admin.saveGuide.mock.calls[0]![0]).toBe('binance');
      expect(sentVersion(client)).toBe(0);
      expect(
        await screen.findByRole('heading', { level: 2, name: 'שלב 1: שלב ראשון' }),
      ).toBeVisible();
    });

    it('holds the form while it saves: the fields read-only, the buttons waiting, never disabled', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockReturnValue(new Promise(() => undefined));
      await openStep(1);

      await saveStep();

      expect(screen.getByLabelText('כותרת שלב 1')).toHaveAttribute('readonly');
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveAttribute('readonly');
      expectUnavailable(screen.getByRole('button', { name: 'שמירת השלב' }));
      expectUnavailable(screen.getByRole('button', { name: 'הוספת שלב' }));
      expectUnavailable(screen.getByRole('button', { name: 'מחיקת השלב (שלב 2)' }));
      expectUnavailable(screen.getByRole('button', { name: 'מחיקת הפסקה (פריט 1 בשלב 1)' }));
      expect(document.querySelector('main [disabled]')).toBeNull();
    });
  });

  describe('leaving', () => {
    it('closes the step straight away when nothing was changed, and puts the focus back on its edit button', async () => {
      const client = await renderEditor();
      await openStep(1);

      await cancelStep();

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.queryByLabelText('כותרת שלב 1')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'עריכת השלב (שלב 1)' })).toHaveFocus();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('closes a new step that was opened and not written in without asking, and puts the focus on the button that adds a step', async () => {
      await renderEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));

      await cancelStep();

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.queryByLabelText('כותרת שלב 3')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'הוספת שלב' })).toHaveFocus();
    });

    it('puts focus on the editor’s own heading when it opens, and leaves it for the page it came from by the way back', async () => {
      // Through the whole app: the focus of a route change is `RouteFocus`'s, which lands on the h1 of the page.
      renderAppRoutes('/strategies/bot-1/start?exchange=binance', {
        client: adminAuth(),
        botsClient: setup(),
      });
      await chooseModeAndGoOn();
      await userEvent.click(await screen.findByRole('link', { name: 'עריכת המדריך' }));

      const editorHeading = await screen.findByRole('heading', TITLE);
      await waitFor(() => expect(editorHeading).toHaveFocus());

      await userEvent.click(await screen.findByRole('link', { name: 'חזרה' }));

      // The page it came from: the flow, which opens again at its first step after the exchange - the mode, as the memory of the page is gone.
      expect(screen.queryByRole('heading', TITLE)).toBeNull();
      const flowHeading = await screen.findByRole('heading', { level: 2, name: 'מצב המסחר' });
      await waitFor(() => expect(flowHeading).toHaveFocus());
      await chooseModeAndGoOn();
      expect(await screen.findByRole('link', { name: 'עריכת המדריך' })).toBeInTheDocument();
    });

    it('asks before throwing away the changes of the step, and can go back to them', async () => {
      const client = await renderEditor();
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await cancelStep();
      const dialog = await screen.findByRole('alertdialog', { name: 'לבטל את השינויים?' });
      expect(
        within(dialog).getByText('השינויים שלא נשמרו יימחקו, והשלב יישאר כפי שנשמר.'),
      ).toBeVisible();
      expect(screen.getByRole('button', { name: 'להמשיך לערוך' })).toHaveFocus();

      await userEvent.click(screen.getByRole('button', { name: 'להמשיך לערוך' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');

      await cancelStep();
      await userEvent.click(await screen.findByRole('button', { name: 'ביטול השינויים' }));

      // The step is closed and stays as it was saved.
      expect(
        await screen.findByRole('heading', { level: 2, name: 'שלב 1: פתיחת תת-חשבון' }),
      ).toBeVisible();
      expect(screen.getByRole('button', { name: 'עריכת השלב (שלב 1)' })).toHaveFocus();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('asks as well about a new step that was written in', async () => {
      await renderEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));
      await userEvent.type(screen.getByLabelText('כותרת שלב 3'), 'משהו');

      await cancelStep();

      expect(await screen.findByRole('alertdialog', { name: 'לבטל את השינויים?' })).toBeVisible();
    });

    it('asks as well when the person goes by the header, and keeps them here when they stay', async () => {
      await renderEditor();
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('link', { name: 'בוטים' }));

      expect(await screen.findByRole('alertdialog', { name: 'לבטל את השינויים?' })).toBeVisible();
      expect(screen.queryByTestId('where')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'להמשיך לערוך' }));
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');
    });

    it('asks as well when the person goes by the way back of the page', async () => {
      await renderEditor();
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));

      expect(await screen.findByRole('alertdialog', { name: 'לבטל את השינויים?' })).toBeVisible();
    });

    it('goes where the person was headed when they choose to cancel the changes', async () => {
      await renderEditor();
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('link', { name: 'בוטים' }));
      await userEvent.click(await screen.findByRole('button', { name: 'ביטול השינויים' }));

      expect(await screen.findByTestId('where')).toHaveTextContent('/bots');
    });

    it('does not ask about a change that was made and undone', async () => {
      await renderEditor();
      await openStep(1);
      const title = screen.getByLabelText('כותרת שלב 1');
      await userEvent.type(title, 'x');
      await userEvent.type(title, '{Backspace}');

      await cancelStep();

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.queryByLabelText('כותרת שלב 1')).not.toBeInTheDocument();
    });

    it('does not ask about the step that was just saved, nor about any other', async () => {
      await renderEditor();
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await saveStep();
      await screen.findByRole('heading', { level: 2, name: 'שלב 1: פתיחת תת-חשבון (ערוך)' });

      await userEvent.click(screen.getByRole('link', { name: 'בוטים' }));

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(await screen.findByTestId('where')).toHaveTextContent('/bots');
    });

    it('keeps the question out of the way of a save that failed: the draft stays and nothing is asked until the person leaves', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      await openStep(1);
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await saveStep();

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });

  describe('leaving with a draft, when the person is no longer signed in (iron rule S9)', () => {
    const DRAFT = 'טיוטה סודית של המפעיל';

    const shown = () =>
      `${document.body.textContent ?? ''} ${[...document.querySelectorAll('input, textarea')]
        .map((field) => (field as HTMLInputElement).value)
        .join(' ')}`;

    const openDirtyEditor = async () => {
      const bus = createSessionBus();
      const auth = adminAuth();
      const botsClient = setup();
      renderAppRoutes('/guides/binance/edit', {
        client: auth,
        botsClient,
        sessionSync: bus.tab(),
      });
      await screen.findByRole('button', { name: 'עריכת השלב (שלב 1)' });
      await settled();
      await openStep(1);
      const title = await screen.findByLabelText('כותרת שלב 1');
      await userEvent.type(title, ` ${DRAFT}`);
      expect(shown()).toContain(DRAFT);
      return { bus, auth, botsClient };
    };

    it('a sign-out from the header is not held: no question, and no draft left on the screen', async () => {
      await openDirtyEditor();

      await userEvent.click(screen.getByRole('button', { name: 'התנתקות' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(shown()).not.toContain(DRAFT);
    });

    it('a sign-out in another tab is not held either', async () => {
      const { bus } = await openDirtyEditor();

      act(() => bus.tab().announce('signed-out'));

      expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(shown()).not.toContain(DRAFT);
    });

    it('a step save that the API answers with 401 asks who is signed in, and a session that ended takes the draft with it', async () => {
      const { auth, botsClient } = await openDirtyEditor();
      botsClient.admin.saveGuide.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));
      auth.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));

      await saveStep();

      expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(shown()).not.toContain(DRAFT);
    });

    it('a picture that the API answers with 401 does the same', async () => {
      const { auth, botsClient } = await openDirtyEditor();
      botsClient.admin.uploadGuideImage.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));
      auth.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));

      await userEvent.upload(pickerOf(1), png());

      expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
      expect(shown()).not.toContain(DRAFT);
    });

    it('a move that the API answers with 401 does the same (new)', async () => {
      const bus = createSessionBus();
      const auth = adminAuth();
      const botsClient = setup();
      renderAppRoutes('/guides/binance/edit', {
        client: auth,
        botsClient,
        sessionSync: bus.tab(),
      });
      await screen.findByRole('button', { name: 'הוספת שלב' });
      await settled();
      botsClient.admin.saveGuide.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));
      auth.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
    });

    it('a session that ended (the API answers 401) is not held, and the draft goes with it', async () => {
      const { bus, auth } = await openDirtyEditor();
      auth.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));

      act(() => bus.tab().announce('signed-in'));

      expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(shown()).not.toContain(DRAFT);
    });
  });

  describe('limits', () => {
    it('stops offering more steps at the maximum, and says why beside the button', async () => {
      const many = Array.from({ length: GUIDE_LIMITS.maxSteps }, (_, i) => ({
        id: `s${i}`,
        title: `שלב ${i}`,
        blocks: [],
      }));
      await renderEditor(setup(many));

      const add = screen.getByRole('button', { name: 'הוספת שלב' });
      expectUnavailable(add);
      expect(add).toHaveAccessibleDescription(`במדריך יש כבר ${GUIDE_LIMITS.maxSteps} שלבים`);
    });

    it('stops offering more items in a step at the maximum, and says why beside every button that adds, the ones beside the items too', async () => {
      const full: GuideStep[] = [
        {
          id: 's1',
          title: 'מלא',
          blocks: Array.from({ length: GUIDE_LIMITS.maxBlocksPerStep }, (_, i) => ({
            id: `b${i}`,
            type: 'paragraph' as const,
            text: `פסקה ${i}`,
          })),
        },
      ];
      await renderEditor(setup(full));
      await openStep(1);

      const reason = `בשלב יש כבר ${GUIDE_LIMITS.maxBlocksPerStep} פריטים`;
      const buttons = [
        screen.getByRole('button', { name: 'הוספת פסקה' }),
        screen.getByRole('button', { name: 'הוספת תמונה לשלב 1' }),
        screen.getByRole('button', { name: 'הוספת תמונה אחרי פריט 1 בשלב 1' }),
        screen.getByRole('button', {
          name: `הוספת תמונה אחרי פריט ${GUIDE_LIMITS.maxBlocksPerStep} בשלב 1`,
        }),
      ];
      for (const button of buttons) {
        expectUnavailable(button);
        expect(button).toHaveAccessibleDescription(reason);
      }
    });
  });

  it('keeps an admin on the guide when it cannot be loaded', async () => {
    const client = setup();
    client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    await renderFlow(client, 'admin');

    const alert = await screen.findByRole('alert');
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
    // No editor to offer where there is no guide to edit: the link is for a guide that loaded ("כתיבת המדריך" says there is none).
    expect(screen.queryByRole('link', { name: /המדריך/ })).not.toBeInTheDocument();
  });
});
