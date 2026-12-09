import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { GUIDE_IMAGE_MAX_BYTES, GUIDE_LIMITS, type GuideStep } from '@app/shared';
import { ApiError } from '../../api/http.js';
import { expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleCatalogBot, sampleGuide } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { renderAppRoutes } from '../../test/renderAppRoutes.js';
import { createSessionBus } from '../../test/sessionBus.js';
import { StartTradingPage } from '../strategies/StartTradingPage.js';
import { GuideEditPage } from './GuideEditPage.js';

// The editor of the guide in the new look (docs/design/trading.md, round 4, "The guide editor"). Every test of the old editor is here, made
// for the new one; the ones that are new are at the end of each group.

const IMAGE_ID = 'a'.repeat(24);
const NEW_IMAGE_ID = 'c'.repeat(24);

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

const setup = (guideSteps: GuideStep[] = steps()) => {
  const client = createFakeBotsClient();
  client.getBot.mockResolvedValue(
    sampleCatalogBot({ id: 'bot-1', supportedExchanges: ['binance'] }),
  );
  client.getGuide.mockResolvedValue(
    sampleGuide({ version: guideSteps.length > 0 ? 1 : 0, steps: guideSteps }),
  );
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

/** The editor on its own page, as an operator with two-factor meets it. */
const renderEditor = async (client = setup(), route = '/guides/binance/edit') => {
  renderApp(
    <Routes>
      <Route path="/guides/:exchange/edit" element={<GuideEditPage />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    { route, botsClient: client, client: adminAuth() },
  );
  await screen.findByRole('heading', TITLE);
  await screen.findByRole('button', { name: 'שמירת המדריך' });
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
  await screen.findByRole('button', { name: 'שמירת המדריך' });
  await settled();
  return client;
};

/** The note that stands in the page; the announcer, outside `main`, says the same words to a screen reader. */
const noteInPage = (text: string) => within(screen.getByRole('main')).getByText(text);

const save = () => userEvent.click(screen.getByRole('button', { name: 'שמירת המדריך' }));
const png = () => new File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' });

/** The hidden picker of a step: the button reaches it, and the tests give it a file the way a dragged-in file would. */
const pickerOf = (stepNumber: number): HTMLInputElement => {
  const card = screen.getByRole('group', { name: `שלב ${stepNumber}` });
  return card.querySelector('input[type="file"]') as HTMLInputElement;
};

const saved = (client: ReturnType<typeof setup>) => client.admin.saveGuide.mock.calls[0]![1].steps;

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

    it('invites an admin to write a guide that does not exist yet', async () => {
      await renderFlow(setup([]), 'admin');
      expect(await screen.findByRole('link', { name: 'כתיבת המדריך' })).toBeInTheDocument();
    });
  });

  describe('editing', () => {
    it('shows every step with its title, paragraphs and screenshots ready to change', async () => {
      await renderEditor();

      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון');
      expect(screen.getByLabelText('כותרת שלב 2')).toHaveValue('יצירת מפתח');
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveValue('נכנסים להגדרות.');
      expect(screen.getByLabelText('תיאור התמונה, לקוראי מסך (פריט 2 בשלב 1)')).toHaveValue(
        'מסך ההגדרות',
      );
      expect(screen.getByRole('img', { name: 'מסך ההגדרות' })).toHaveAttribute(
        'src',
        `https://api.test/api/guide-images/${IMAGE_ID}`,
      );
    });

    it('makes a group of each step and not a landmark: a guide of thirty steps is not thirty regions to walk past', async () => {
      await renderEditor();

      expect(within(screen.getByRole('main')).queryAllByRole('region')).toHaveLength(0);
      expect(screen.getByRole('group', { name: 'שלב 1' })).toBeVisible();
    });

    it('names every button so that the name contains the word that is seen on it (label in name, WCAG 2.5.3)', async () => {
      await renderEditor();

      for (const button of within(screen.getByRole('main')).getAllByRole('button')) {
        const seen = button.textContent?.trim() ?? '';
        const name = button.getAttribute('aria-label');
        if (name !== null && seen !== '') expect(name, seen).toContain(seen);
      }
    });

    it('is a page with one h1, a card for each step, and the steps and the items as lists', async () => {
      await renderEditor();

      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(screen.getByRole('group', { name: 'שלב 1' })).toBeVisible();
      expect(screen.getByRole('group', { name: 'שלב 2' })).toBeVisible();
      const items = within(screen.getByRole('group', { name: 'שלב 1' })).getAllByRole('listitem');
      expect(items).toHaveLength(2);
    });

    it('warns the admin to hide secrets in screenshots before anyone uploads one', async () => {
      await renderEditor();

      expect(screen.getByRole('status')).toHaveTextContent('הסתירו בו מפתחות API');
    });

    it('saves an edited paragraph and title against the version it was based on, then shows the result', async () => {
      const client = await openFromGuide();
      const edited = steps();
      edited[0]!.title = 'פתיחת תת-חשבון חדש';
      edited[0]!.blocks[0] = { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות החשבון.' };
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2, steps: edited }));
      client.getGuide.mockResolvedValue(sampleGuide({ version: 2, steps: edited }));

      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'פתיחת תת-חשבון חדש');
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await userEvent.type(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'), 'נכנסים להגדרות החשבון.');
      await save();

      expect(client.admin.saveGuide).toHaveBeenCalledWith('binance', {
        expectedVersion: 1,
        steps: edited,
      });
      // Back at the flow, whose mode was in the memory of the page the editor replaced: the mode again, then the guide as it was saved.
      await chooseModeAndGoOn();
      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון חדש' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /עריכת המדריך ל-/ })).not.toBeInTheDocument();
      // A saved draft goes without being asked about, though it was a draft with changes when the save began.
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('removes a screenshot and only that screenshot, and a note stands where it was', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת התמונה (פריט 2 בשלב 1)' }));

      expect(screen.queryByRole('img', { name: 'מסך ההגדרות' })).not.toBeInTheDocument();
      expect(
        noteInPage('פריט 2 בשלב 1 הוסר מהטיוטה. השינוי יישמר רק עם שמירת המדריך.'),
      ).toBeVisible();
      await save();

      expect(saved(client)[0]!.blocks).toEqual([
        { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' },
      ]);
      expect(saved(client)[1]).toEqual(steps()[1]);
    });

    it('puts the focus on the item that took its place when one is removed', async () => {
      await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת הפסקה (פריט 1 בשלב 1)' }));

      expect(screen.getByLabelText('תיאור התמונה, לקוראי מסך (פריט 1 בשלב 1)')).toHaveFocus();
    });

    it('puts the focus on the item before it when the last one is removed', async () => {
      await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת התמונה (פריט 2 בשלב 1)' }));

      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveFocus();
    });

    it('puts the focus on the button that adds, when the last item of a step is removed', async () => {
      await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת הפסקה (פריט 1 בשלב 2)' }));

      const card = screen.getByRole('group', { name: 'שלב 2' });
      expect(within(card).getByRole('button', { name: 'הוספת פסקה' })).toHaveFocus();
    });

    it('changes the description of a screenshot', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      const alt = screen.getByLabelText('תיאור התמונה, לקוראי מסך (פריט 2 בשלב 1)');
      await userEvent.clear(alt);
      await userEvent.type(alt, 'מסך ניהול המפתחות');
      await save();

      expect(saved(client)[0]!.blocks[1]).toMatchObject({
        type: 'image',
        imageId: IMAGE_ID,
        alt: 'מסך ניהול המפתחות',
      });
    });

    it('adds a step with a paragraph, each with an id of its own, and puts the focus on the new title and then the new text', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));
      expect(screen.getByLabelText('כותרת שלב 3')).toHaveFocus();
      await userEvent.type(screen.getByLabelText('כותרת שלב 3'), 'שלב חדש');
      const addParagraph = screen.getAllByRole('button', { name: 'הוספת פסקה' })[2]!;
      await userEvent.click(addParagraph);
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 3)')).toHaveFocus();
      await userEvent.type(screen.getByLabelText('פסקה (פריט 1 בשלב 3)'), 'טקסט חדש');
      await save();

      expect(saved(client)).toHaveLength(3);
      expect(saved(client)[2]).toMatchObject({
        title: 'שלב חדש',
        blocks: [{ type: 'paragraph', text: 'טקסט חדש' }],
      });
      const ids = saved(client).flatMap((step) => [step.id, ...step.blocks.map((b) => b.id)]);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('deletes a step without asking, says so where it was, and puts the focus on the step that took its place', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת השלב (שלב 1)' }));

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(noteInPage('שלב 1 הוסר מהטיוטה. השינוי יישמר רק עם שמירת המדריך.')).toBeVisible();
      expect(screen.getByRole('heading', { level: 2, name: 'שלב 1' })).toHaveFocus();
      await save();

      expect(saved(client).map((step) => step.id)).toEqual(['s2']);
    });

    it('puts the focus on the button that adds a step when the last step is deleted', async () => {
      await renderEditor(setup([steps()[0]!]));

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת השלב (שלב 1)' }));

      expect(screen.getByRole('button', { name: 'הוספת שלב' })).toHaveFocus();
      expect(noteInPage('שלב 1 הוסר מהטיוטה. השינוי יישמר רק עם שמירת המדריך.')).toBeVisible();
    });

    it('reorders steps and the items inside a step, and cannot move past either end', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      expectUnavailable(screen.getByRole('button', { name: 'הזזת שלב 1 למעלה' }));
      expectUnavailable(screen.getByRole('button', { name: 'הזזת שלב 2 למטה' }));
      expectUnavailable(screen.getByRole('button', { name: 'הזזת פריט 1 בשלב 1 למעלה' }));
      expectUnavailable(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 1 למטה' }));

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));
      // After the move, the old second step is first; move the image above the paragraph there.
      await userEvent.click(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 2 למעלה' }));
      await save();

      expect(saved(client).map((step) => step.id)).toEqual(['s2', 's1']);
      expect(saved(client)[1]!.blocks.map((block) => block.id)).toEqual(['b2', 'b1']);
    });

    it('keeps the focus on the button that was pressed to move, where it is now, even at the end of the list', async () => {
      await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));

      // The step is now the second and the last: its button cannot move it further, and it is still the one with the focus.
      const here = screen.getByRole('button', { name: 'הזזת שלב 2 למטה' });
      expect(here).toHaveFocus();
      expectUnavailable(here);
      expect(document.querySelector('main [disabled]')).toBeNull();
    });

    it('says a move politely, with where the thing is now', async () => {
      await renderEditor();

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));

      expect(document.querySelector('[aria-live="polite"][aria-atomic="true"]')).toHaveTextContent(
        'שלב 1 הוזז, והוא עכשיו שלב 2.',
      );
    });
  });

  describe('screenshots', () => {
    it('uploads a screenshot for this exchange and adds it to the step, needing a description before saving', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockResolvedValue({
        id: NEW_IMAGE_ID,
        contentType: 'image/png',
        size: 3,
      });
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));
      const file = png();

      await userEvent.upload(pickerOf(2), file);

      expect(client.admin.uploadGuideImage).toHaveBeenCalledWith('binance', file);
      const newAlt = await screen.findByLabelText('תיאור התמונה, לקוראי מסך (פריט 2 בשלב 2)');
      expect(newAlt).toHaveValue('');
      // The new picture comes in with no description, and the focus goes to the field that asks for it.
      expect(newAlt).toHaveFocus();

      // Announced for screen readers, which would not notice the button label change.
      expect(screen.getByText('התמונה נוספה לשלב 2. יש להוסיף לה תיאור')).toBeInTheDocument();

      // No description yet: the editor says what to fix and sends nothing.
      await save();
      expect(
        await screen.findByRole('link', { name: 'שלב 2, פריט 2: חסר תיאור לתמונה' }),
      ).toBeVisible();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();

      await userEvent.type(newAlt, 'מסך יצירת מפתח');
      await save();

      expect(saved(client)[1]!.blocks[1]).toMatchObject({
        type: 'image',
        imageId: NEW_IMAGE_ID,
        alt: 'מסך יצירת מפתח',
      });
    });

    it('holds the step while the picture is sent: the button says so and waits, and nothing else moves', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockReturnValue(new Promise(() => undefined));

      await userEvent.upload(pickerOf(1), png());

      const sending = await screen.findByRole('button', { name: 'הוספת תמונה לשלב 1' });
      expect(sending).toHaveTextContent('מעלה תמונה...');
      expectUnavailable(sending);
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveAttribute('readonly');
      expectUnavailable(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));
      expectUnavailable(screen.getByRole('button', { name: 'שמירת המדריך' }));
      expect(document.querySelector('main [disabled]')).toBeNull();
    });

    it('refuses a file that is not a PNG, JPEG or WebP before sending it anywhere', async () => {
      const client = await renderEditor();
      // The input filters by `accept`; bypass that the way a dragged-in file would.
      const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
      await userEvent.upload(pickerOf(1), svg, { applyAccept: false });

      expect(await screen.findByRole('alert')).toHaveTextContent('PNG, JPEG');
      expect(client.admin.uploadGuideImage).not.toHaveBeenCalled();
    });

    it('refuses a file over the size limit before sending it anywhere', async () => {
      const client = await renderEditor();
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

      await userEvent.upload(pickerOf(1), png());

      expect(await screen.findByRole('alert')).toHaveTextContent('PNG, JPEG');
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveValue('נכנסים להגדרות.');
      expect(
        screen.queryByLabelText('תיאור התמונה, לקוראי מסך (פריט 3 בשלב 1)'),
      ).not.toBeInTheDocument();
    });

    it('is reached by a button that opens the picker, and the picker itself is not a stop of its own', async () => {
      await renderEditor();

      const picker = pickerOf(1);
      expect(picker).toHaveAttribute('tabindex', '-1');
      expect(picker).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByRole('button', { name: 'הוספת תמונה לשלב 1' })).toBeVisible();
    });
  });

  describe('saving', () => {
    it('lists what is missing, by step, and sends nothing', async () => {
      const client = await renderEditor();
      await userEvent.clear(screen.getByLabelText('כותרת שלב 2'));
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await save();

      const summary = screen.getByRole('heading', { level: 2, name: 'יש לתקן לפני השמירה:' });
      const links = within(summary.parentElement as HTMLElement).getAllByRole('link');
      expect(links.map((link) => link.textContent)).toEqual([
        'שלב 1, פריט 1: הפסקה ריקה',
        'שלב 2: חסרה כותרת',
      ]);
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('marks each bad field where it is, with its words tied to it', async () => {
      await renderEditor();
      await userEvent.clear(screen.getByLabelText('כותרת שלב 2'));
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await save();

      const title = screen.getByLabelText('כותרת שלב 2');
      const text = screen.getByLabelText('פסקה (פריט 1 בשלב 1)');
      expect(title).toBeInvalid();
      expect(title).toHaveAccessibleDescription('חסרה כותרת');
      expect(text).toBeInvalid();
      expect(text).toHaveAccessibleDescription('הפסקה ריקה');
      expect(screen.getByLabelText('כותרת שלב 1')).toBeValid();
    });

    it('puts the focus on the summary when a save is refused, and on the field when its link is pressed', async () => {
      await renderEditor();
      await userEvent.clear(screen.getByLabelText('כותרת שלב 2'));
      await save();

      expect(screen.getByRole('heading', { name: 'יש לתקן לפני השמירה:' })).toHaveFocus();
      await userEvent.click(screen.getByRole('link', { name: 'שלב 2: חסרה כותרת' }));

      expect(screen.getByLabelText('כותרת שלב 2')).toHaveFocus();
    });

    it('takes a problem off the list and off its field as it is fixed, and the summary goes with the last', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));
      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await userEvent.clear(screen.getByLabelText('כותרת שלב 2'));
      await save();
      expect(screen.getAllByRole('link', { name: /חסרה כותרת/ })).toHaveLength(2);

      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'כותרת');

      expect(screen.getAllByRole('link', { name: /חסרה כותרת/ })).toHaveLength(1);
      expect(screen.getByLabelText('כותרת שלב 1')).toBeValid();
      await userEvent.type(screen.getByLabelText('כותרת שלב 2'), 'כותרת');
      expect(screen.queryByRole('heading', { name: 'יש לתקן לפני השמירה:' })).toBeNull();
    });

    it('refuses a text that is longer than the API takes, and says so beside the field', async () => {
      const client = await renderEditor();
      fireEvent.change(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'), {
        target: { value: 'ש'.repeat(GUIDE_LIMITS.paragraphMax + 1) },
      });
      await save();

      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveAccessibleDescription(
        `הפסקה יכולה להכיל עד ${GUIDE_LIMITS.paragraphMax} תווים`,
      );
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('does not scold a step or a picture that was added after a refused save, before it is written', async () => {
      const client = await renderEditor();
      client.admin.uploadGuideImage.mockResolvedValue({
        id: NEW_IMAGE_ID,
        contentType: 'image/png',
        size: 3,
      });
      await userEvent.clear(screen.getByLabelText('כותרת שלב 2'));
      await save();
      expect(screen.getAllByRole('link', { name: /חסרה כותרת/ })).toHaveLength(1);

      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));
      await userEvent.upload(pickerOf(1), png());
      await screen.findByLabelText('תיאור התמונה, לקוראי מסך (פריט 3 בשלב 1)');

      expect(screen.getByLabelText('כותרת שלב 3')).toBeValid();
      expect(screen.getByLabelText('תיאור התמונה, לקוראי מסך (פריט 3 בשלב 1)')).toBeValid();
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
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await save();
      await userEvent.click(screen.getByRole('link', { name: 'בוטים' }));
      await userEvent.click(await screen.findByRole('button', { name: 'ביטול השינויים' }));
      expect(await screen.findByTestId('where')).toHaveTextContent('/bots');

      await act(async () => resolveSave(sampleGuide({ version: 2 })));

      expect(screen.getByTestId('where')).toHaveTextContent('/bots');
    });

    it('tells the admin someone else saved first, and offers the current version', async () => {
      const client = await openFromGuide();
      client.admin.saveGuide.mockRejectedValue(new ApiError(409, 'GUIDE_VERSION_CONFLICT', 'x'));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await save();

      expect(await screen.findByRole('alert')).toHaveTextContent('שונה בינתיים על ידי מישהו אחר');
      // Their work is still on screen until they choose to drop it.
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');

      client.getGuide.mockResolvedValue(
        sampleGuide({ version: 2, steps: [{ id: 's9', title: 'גרסה של מישהו אחר', blocks: [] }] }),
      );
      await userEvent.click(screen.getByRole('button', { name: 'טעינת הגרסה העדכנית' }));

      // The editor opens again on what is saved now: the guide was read for the flow, for the editor, and again here.
      expect(await screen.findByDisplayValue('גרסה של מישהו אחר')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(client.getGuide).toHaveBeenCalledTimes(3);
    });

    it('keeps the draft and says so when the save fails for any other reason', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await save();

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'טעינת הגרסה העדכנית' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');
    });

    it('writes a first guide against version 0', async () => {
      const client = setup([]);
      await renderFlow(client, 'admin');
      await userEvent.click(await screen.findByRole('link', { name: 'כתיבת המדריך' }));
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 1 }));

      await userEvent.click(await screen.findByRole('button', { name: 'הוספת שלב' }));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'שלב ראשון');
      await save();

      expect(client.admin.saveGuide.mock.calls[0]![0]).toBe('binance');
      expect(client.admin.saveGuide.mock.calls[0]![1].expectedVersion).toBe(0);
    });

    it('holds the form while it saves: the fields read-only, the buttons waiting, never disabled', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockReturnValue(new Promise(() => undefined));

      await save();

      expect(screen.getByLabelText('כותרת שלב 1')).toHaveAttribute('readonly');
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveAttribute('readonly');
      expectUnavailable(screen.getByRole('button', { name: 'שמירת המדריך' }));
      expectUnavailable(screen.getByRole('button', { name: 'הוספת שלב' }));
      expectUnavailable(screen.getByRole('button', { name: 'מחיקת השלב (שלב 1)' }));
      expect(document.querySelector('main [disabled]')).toBeNull();
    });
  });

  describe('leaving', () => {
    it('closes straight away when nothing was changed', async () => {
      await openFromGuide();

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      await chooseModeAndGoOn();

      expect(await screen.findByRole('link', { name: 'עריכת המדריך' })).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('puts focus on the editor’s own heading when it opens, and leaves it for the page it came from when it closes', async () => {
      // Through the whole app: the focus of a route change is `RouteFocus`'s, which lands on the h1 of the page.
      renderAppRoutes('/strategies/bot-1/start?exchange=binance', {
        client: adminAuth(),
        botsClient: setup(),
      });
      await chooseModeAndGoOn();
      await userEvent.click(await screen.findByRole('link', { name: 'עריכת המדריך' }));

      const editorHeading = await screen.findByRole('heading', TITLE);
      await waitFor(() => expect(editorHeading).toHaveFocus());

      await userEvent.click(await screen.findByRole('button', { name: 'ביטול' }));

      // The page it came from: the flow, which opens again at its first step after the exchange - the mode, as the memory of the page is gone.
      expect(screen.queryByRole('heading', TITLE)).toBeNull();
      const flowHeading = await screen.findByRole('heading', { level: 2, name: 'מצב המסחר' });
      await waitFor(() => expect(flowHeading).toHaveFocus());
      await chooseModeAndGoOn();
      expect(await screen.findByRole('link', { name: 'עריכת המדריך' })).toBeInTheDocument();
    });

    it('asks before throwing away changes, and can go back to them', async () => {
      const client = await openFromGuide();
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      const dialog = await screen.findByRole('alertdialog', { name: 'לבטל את השינויים?' });
      expect(within(dialog).getByText(/השינויים שלא נשמרו יימחקו/)).toBeVisible();
      expect(screen.getByRole('button', { name: 'להמשיך לערוך' })).toHaveFocus();

      await userEvent.click(screen.getByRole('button', { name: 'להמשיך לערוך' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      await userEvent.click(await screen.findByRole('button', { name: 'ביטול השינויים' }));
      await chooseModeAndGoOn();

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('asks as well when the person goes by the header, and keeps them here when they stay', async () => {
      await renderEditor();
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('link', { name: 'בוטים' }));

      expect(await screen.findByRole('alertdialog', { name: 'לבטל את השינויים?' })).toBeVisible();
      expect(screen.queryByTestId('where')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'להמשיך לערוך' }));
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');
    });

    it('goes where the person was headed when they choose to cancel the changes', async () => {
      await renderEditor();
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('link', { name: 'בוטים' }));
      await userEvent.click(await screen.findByRole('button', { name: 'ביטול השינויים' }));

      expect(await screen.findByTestId('where')).toHaveTextContent('/bots');
    });

    it('does not ask about a change that was made and undone', async () => {
      await renderEditor();
      const title = screen.getByLabelText('כותרת שלב 1');
      await userEvent.type(title, 'x');
      await userEvent.type(title, '{Backspace}');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(await screen.findByTestId('where')).toHaveTextContent('/strategies');
    });

    it('keeps the question out of the way of a save that failed: the draft stays and nothing is asked until the person leaves', async () => {
      const client = await renderEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await save();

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
      const title = await screen.findByLabelText('כותרת שלב 1');
      await settled();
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

    it('a save that the API answers with 401 asks who is signed in, and a session that ended takes the draft with it', async () => {
      const { auth, botsClient } = await openDirtyEditor();
      botsClient.admin.saveGuide.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));
      auth.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));

      await save();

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

    it('stops offering more items in a step at the maximum, and says why beside the buttons', async () => {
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

      const reason = `בשלב יש כבר ${GUIDE_LIMITS.maxBlocksPerStep} פריטים`;
      const addParagraph = screen.getByRole('button', { name: 'הוספת פסקה' });
      const addImage = screen.getByRole('button', { name: 'הוספת תמונה לשלב 1' });
      expectUnavailable(addParagraph);
      expectUnavailable(addImage);
      expect(addParagraph).toHaveAccessibleDescription(reason);
      expect(addImage).toHaveAccessibleDescription(reason);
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
