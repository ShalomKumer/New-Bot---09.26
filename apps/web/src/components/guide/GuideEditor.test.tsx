import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { GUIDE_IMAGE_MAX_BYTES, GUIDE_LIMITS, type GuideStep } from '@app/shared';
import { ApiError } from '../../api/http.js';
import { expectUnavailable } from '../../test/availability.js';
import { sampleUser, createFakeAuthClient } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleCatalogBot, sampleGuide } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { GuideEditPage } from '../../pages/guides/GuideEditPage.js';
import { StartTradingPage } from '../../pages/strategies/StartTradingPage.js';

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

const renderFlow = (client: ReturnType<typeof setup>, role: 'admin' | 'user') => {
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
    { route: '/strategies/bot-1/start?exchange=binance&step=1', botsClient: client, client: auth },
  );
};

/** Opens the editor the way an admin does: from the guide itself, by the link to the editor's own page. */
const openEditor = async (client = setup()) => {
  renderFlow(client, 'admin');
  await userEvent.click(await screen.findByRole('link', { name: /עריכת המדריך|כתיבת המדריך/ }));
  await screen.findByRole('heading', { level: 2, name: 'עריכת המדריך ל-Binance' });
  return client;
};

const save = () => userEvent.click(screen.getByRole('button', { name: 'שמירת המדריך' }));

const png = () => new File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' });

describe('GuideEditor', () => {
  describe('who sees it', () => {
    it('is offered to an admin, on the guide', async () => {
      renderFlow(setup(), 'admin');
      expect(await screen.findByRole('link', { name: 'עריכת המדריך' })).toBeInTheDocument();
    });

    it('is never offered to a regular user, who never reaches the admin API', async () => {
      const client = setup();
      renderFlow(client, 'user');

      await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });
      expect(
        screen.queryByRole('link', { name: /עריכת המדריך|כתיבת המדריך/ }),
      ).not.toBeInTheDocument();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
      expect(client.admin.uploadGuideImage).not.toHaveBeenCalled();
    });

    it('invites an admin to write a guide that does not exist yet', async () => {
      renderFlow(setup([]), 'admin');
      expect(await screen.findByRole('link', { name: 'כתיבת המדריך' })).toBeInTheDocument();
    });
  });

  describe('editing', () => {
    it('shows every step with its title, paragraphs and screenshots ready to change', async () => {
      await openEditor();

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

    it('warns the admin to hide secrets in screenshots before anyone uploads one', async () => {
      await openEditor();
      expect(screen.getByRole('status')).toHaveTextContent('הסתירו בו מפתחות API');
    });

    it('saves an edited paragraph and title against the version it was based on, then shows the result', async () => {
      const client = await openEditor();
      const saved = steps();
      saved[0]!.title = 'פתיחת תת-חשבון חדש';
      saved[0]!.blocks[0] = { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות החשבון.' };
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2, steps: saved }));
      client.getGuide.mockResolvedValue(sampleGuide({ version: 2, steps: saved }));

      await userEvent.clear(screen.getByLabelText('כותרת שלב 1'));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'פתיחת תת-חשבון חדש');
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await userEvent.type(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'), 'נכנסים להגדרות החשבון.');
      await save();

      expect(client.admin.saveGuide).toHaveBeenCalledWith('binance', {
        expectedVersion: 1,
        steps: saved,
      });
      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון חדש' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /עריכת המדריך ל-/ })).not.toBeInTheDocument();
    });

    it('removes a screenshot and only that screenshot', async () => {
      const client = await openEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      await userEvent.click(screen.getByRole('button', { name: 'הסרת התמונה (פריט 2 בשלב 1)' }));
      expect(screen.queryByRole('img', { name: 'מסך ההגדרות' })).not.toBeInTheDocument();
      await save();

      const saved = client.admin.saveGuide.mock.calls[0]![1].steps;
      expect(saved[0]!.blocks).toEqual([{ id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' }]);
      expect(saved[1]).toEqual(steps()[1]);
    });

    it('changes the description of a screenshot', async () => {
      const client = await openEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      const alt = screen.getByLabelText('תיאור התמונה, לקוראי מסך (פריט 2 בשלב 1)');
      await userEvent.clear(alt);
      await userEvent.type(alt, 'מסך ניהול המפתחות');
      await save();

      expect(client.admin.saveGuide.mock.calls[0]![1].steps[0]!.blocks[1]).toMatchObject({
        type: 'image',
        imageId: IMAGE_ID,
        alt: 'מסך ניהול המפתחות',
      });
    });

    it('adds a step with a paragraph, each with an id of its own', async () => {
      const client = await openEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      await userEvent.click(screen.getByRole('button', { name: 'הוספת שלב' }));
      await userEvent.type(screen.getByLabelText('כותרת שלב 3'), 'שלב חדש');
      const addParagraph = screen.getAllByRole('button', { name: 'הוספת פסקה' })[2]!;
      await userEvent.click(addParagraph);
      await userEvent.type(screen.getByLabelText('פסקה (פריט 1 בשלב 3)'), 'טקסט חדש');
      await save();

      const saved = client.admin.saveGuide.mock.calls[0]![1].steps;
      expect(saved).toHaveLength(3);
      expect(saved[2]).toMatchObject({
        title: 'שלב חדש',
        blocks: [{ type: 'paragraph', text: 'טקסט חדש' }],
      });
      const ids = saved.flatMap((step) => [step.id, ...step.blocks.map((block) => block.id)]);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('deletes a step', async () => {
      const client = await openEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      await userEvent.click(screen.getByRole('button', { name: 'מחיקת שלב 1' }));
      await save();

      expect(client.admin.saveGuide.mock.calls[0]![1].steps.map((step) => step.id)).toEqual(['s2']);
    });

    it('reorders steps and the items inside a step, and cannot move past either end', async () => {
      const client = await openEditor();
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));

      expect(screen.getByRole('button', { name: 'הזזת שלב 1 למעלה' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'הזזת שלב 2 למטה' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'הזזת פריט 1 בשלב 1 למעלה' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 1 למטה' })).toBeDisabled();

      await userEvent.click(screen.getByRole('button', { name: 'הזזת שלב 1 למטה' }));
      // After the move, the old second step is first; move the image above the paragraph there.
      await userEvent.click(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 2 למעלה' }));
      await save();

      const saved = client.admin.saveGuide.mock.calls[0]![1].steps;
      expect(saved.map((step) => step.id)).toEqual(['s2', 's1']);
      expect(saved[1]!.blocks.map((block) => block.id)).toEqual(['b2', 'b1']);
    });
  });

  describe('screenshots', () => {
    it('uploads a screenshot for this exchange and adds it to the step, needing a description before saving', async () => {
      const client = await openEditor();
      client.admin.uploadGuideImage.mockResolvedValue({
        id: NEW_IMAGE_ID,
        contentType: 'image/png',
        size: 3,
      });
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 2 }));
      const file = png();

      await userEvent.upload(screen.getByLabelText('הוספת תמונה לשלב 2'), file);

      expect(client.admin.uploadGuideImage).toHaveBeenCalledWith('binance', file);
      const newAlt = await screen.findByLabelText('תיאור התמונה, לקוראי מסך (פריט 2 בשלב 2)');
      expect(newAlt).toHaveValue('');

      // Announced for screen readers, which would not notice the button label change.
      expect(screen.getByText('התמונה נוספה לשלב 2. יש להוסיף לה תיאור')).toBeInTheDocument();

      // No description yet: the editor says what to fix and sends nothing.
      await save();
      expect(await screen.findByRole('alert')).toHaveTextContent('שלב 2, פריט 2: חסר תיאור לתמונה');
      expect(client.admin.saveGuide).not.toHaveBeenCalled();

      await userEvent.type(newAlt, 'מסך יצירת מפתח');
      await save();

      expect(client.admin.saveGuide.mock.calls[0]![1].steps[1]!.blocks[1]).toMatchObject({
        type: 'image',
        imageId: NEW_IMAGE_ID,
        alt: 'מסך יצירת מפתח',
      });
    });

    it('refuses a file that is not a PNG, JPEG or WebP before sending it anywhere', async () => {
      const client = await openEditor();
      // The input filters by `accept`; bypass that the way a dragged-in file would.
      const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
      await userEvent.upload(screen.getByLabelText('הוספת תמונה לשלב 1'), svg, {
        applyAccept: false,
      });

      expect(await screen.findByRole('alert')).toHaveTextContent('PNG, JPEG');
      expect(client.admin.uploadGuideImage).not.toHaveBeenCalled();
    });

    it('refuses a file over the size limit before sending it anywhere', async () => {
      const client = await openEditor();
      const big = new File([new Uint8Array(GUIDE_IMAGE_MAX_BYTES + 1)], 'big.png', {
        type: 'image/png',
      });
      await userEvent.upload(screen.getByLabelText('הוספת תמונה לשלב 1'), big);

      expect(await screen.findByRole('alert')).toHaveTextContent('גדולה מדי');
      expect(client.admin.uploadGuideImage).not.toHaveBeenCalled();
    });

    it('shows why an upload failed and leaves the draft as it was', async () => {
      const client = await openEditor();
      client.admin.uploadGuideImage.mockRejectedValue(
        new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'x'),
      );

      await userEvent.upload(screen.getByLabelText('הוספת תמונה לשלב 1'), png());

      expect(await screen.findByRole('alert')).toHaveTextContent('PNG, JPEG');
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 1)')).toHaveValue('נכנסים להגדרות.');
      expect(
        screen.queryByLabelText('תיאור התמונה, לקוראי מסך (פריט 3 בשלב 1)'),
      ).not.toBeInTheDocument();
    });
  });

  describe('saving', () => {
    it('lists what is missing, by step, and sends nothing', async () => {
      const client = await openEditor();
      await userEvent.clear(screen.getByLabelText('כותרת שלב 2'));
      await userEvent.clear(screen.getByLabelText('פסקה (פריט 1 בשלב 1)'));
      await save();

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('שלב 1, פריט 1: הפסקה ריקה');
      expect(alert).toHaveTextContent('שלב 2: חסרה כותרת');
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('tells the admin someone else saved first, and offers the current version', async () => {
      const client = await openEditor();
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
      const client = await openEditor();
      client.admin.saveGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');
      await save();

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'טעינת הגרסה העדכנית' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');
    });

    it('writes a first guide against version 0', async () => {
      const client = setup([]);
      renderFlow(client, 'admin');
      await userEvent.click(await screen.findByRole('link', { name: 'כתיבת המדריך' }));
      client.admin.saveGuide.mockResolvedValue(sampleGuide({ version: 1 }));

      await userEvent.click(await screen.findByRole('button', { name: 'הוספת שלב' }));
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), 'שלב ראשון');
      await save();

      expect(client.admin.saveGuide.mock.calls[0]![0]).toBe('binance');
      expect(client.admin.saveGuide.mock.calls[0]![1].expectedVersion).toBe(0);
    });
  });

  describe('leaving', () => {
    it('closes straight away when nothing was changed', async () => {
      await openEditor();
      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      expect(await screen.findByRole('link', { name: 'עריכת המדריך' })).toBeInTheDocument();
    });

    it('puts focus on the editor when it opens, and back on the guide when it closes', async () => {
      renderFlow(setup(), 'admin');
      await userEvent.click(await screen.findByRole('link', { name: 'עריכת המדריך' }));

      const editorHeading = await screen.findByRole('heading', {
        level: 2,
        name: 'עריכת המדריך ל-Binance',
      });
      await waitFor(() => expect(editorHeading).toHaveFocus());

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      const guideHeading = await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' });
      await waitFor(() => expect(guideHeading).toHaveFocus());
    });

    it('asks before throwing away changes, and can go back to them', async () => {
      const client = await openEditor();
      await userEvent.type(screen.getByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      expect(screen.getByText('לבטל את השינויים שלא נשמרו?')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'להמשיך לערוך' })).toHaveFocus();

      await userEvent.click(screen.getByRole('button', { name: 'להמשיך לערוך' }));
      expect(screen.getByLabelText('כותרת שלב 1')).toHaveValue('פתיחת תת-חשבון (ערוך)');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      await userEvent.click(screen.getByRole('button', { name: 'כן, לבטל' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'פתיחת תת-חשבון' }),
      ).toBeInTheDocument();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });
  });

  describe('limits', () => {
    it('stops offering more steps at the maximum', async () => {
      const many = Array.from({ length: GUIDE_LIMITS.maxSteps }, (_, i) => ({
        id: `s${i}`,
        title: `שלב ${i}`,
        blocks: [],
      }));
      await openEditor(setup(many));
      expectUnavailable(screen.getByRole('button', { name: 'הוספת שלב' }));
    });

    it('stops offering more items in a step at the maximum', async () => {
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
      await openEditor(setup(full));

      expectUnavailable(screen.getByRole('button', { name: 'הוספת פסקה' }));
      expect(screen.getByLabelText('הוספת תמונה לשלב 1')).toBeDisabled();
    });
  });

  it('keeps an admin on the guide when it cannot be loaded', async () => {
    const client = setup();
    client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderFlow(client, 'admin');

    const alert = await screen.findByRole('alert');
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
    // No editor to offer where there is no guide to edit: the link is for a guide that loaded ("כתיבת המדריך" says there is none).
    expect(screen.queryByRole('link', { name: /המדריך/ })).not.toBeInTheDocument();
  });
});
