import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleGuide } from '../../test/fakeBotsClient.js';
import type { GuideStep } from '@app/shared';
import { renderApp } from '../../test/render.js';
import { GuideEditPage } from './GuideEditPage.js';

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
};

const renderPage = (botsClient = createFakeBotsClient(), route = '/guides/binance/edit') => {
  renderApp(
    <Routes>
      <Route path="/guides/:exchange/edit" element={<GuideEditPage />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

const where = () => screen.getByTestId('where').textContent;

const RETURN = encodeURIComponent('/strategies/bot-1/start?exchange=binance&step=3');
const RETURN_PATH = '/strategies/bot-1/start?exchange=binance&step=3';

const STEPS: GuideStep[] = [
  {
    id: 's1',
    title: 'פתיחת תת-חשבון',
    blocks: [{ id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' }],
  },
  {
    id: 's2',
    title: 'יצירת מפתח',
    blocks: [{ id: 'b2', type: 'paragraph', text: 'לוחצים על יצירה.' }],
  },
];

/** The API as it is: it keeps what it is sent, and answers with the next version. */
const guideClient = () => {
  const client = createFakeBotsClient();
  client.getGuide.mockResolvedValue(sampleGuide({ version: 4, steps: STEPS }));
  client.admin.saveGuide.mockImplementation(async (_exchange, input) =>
    sampleGuide({ version: input.expectedVersion + 1, steps: input.steps }),
  );
  return client;
};

const TITLE_OF_STEP_2 = { level: 1, name: 'עריכת שלב 2 במדריך ל-Binance' } as const;

describe('GuideEditPage', () => {
  it('opens the editor of the exchange named in the address, with its guide', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockResolvedValue(sampleGuide());
    renderPage(client);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'עריכת המדריך ל-Binance' }),
    ).toBeInTheDocument();
    expect(client.getGuide).toHaveBeenCalledWith('binance');
  });

  it('is "not found" for an exchange the site does not know', () => {
    renderPage(createFakeBotsClient(), '/guides/kraken/edit');

    expect(screen.getByText('הדף לא נמצא')).toBeInTheDocument();
  });

  it('goes back to the very screen the operator left by the way back, step and exchange kept', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockResolvedValue(sampleGuide());
    renderPage(client, `/guides/binance/edit?return=${RETURN}`);
    await screen.findByRole('heading', { level: 1, name: 'עריכת המדריך ל-Binance' });

    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));

    expect(where()).toBe('/strategies/bot-1/start?exchange=binance&step=3');
  });

  it.each([
    ['nothing', ''],
    [
      'an address on another site',
      `?return=${encodeURIComponent('https://evil.example/strategies/a/start')}`,
    ],
    ['another page of this app', `?return=${encodeURIComponent('/account')}`],
  ])('goes to the strategies when the way back is %s', async (_name, query) => {
    const client = createFakeBotsClient();
    client.getGuide.mockResolvedValue(sampleGuide());
    renderPage(client, `/guides/binance/edit${query}`);
    await screen.findByRole('heading', { level: 1, name: 'עריכת המדריך ל-Binance' });

    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));

    expect(where()).toBe('/strategies');
  });

  it('says that something went wrong, by the code, when the guide cannot be read', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'a secret detail'));
    renderPage(client);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('משהו השתבש');
    expect(alert).not.toHaveTextContent('a secret detail');
  });

  it('offers a retry and a way back when the guide cannot be read, and the retry reads it again', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    client.getGuide.mockResolvedValueOnce(sampleGuide());
    renderPage(client, `/guides/binance/edit?return=${RETURN}`);

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'עריכת המדריך ל-Binance' }),
    ).toBeInTheDocument();
    expect(client.getGuide).toHaveBeenCalledTimes(2);
  });

  it('goes back from the failed load to the screen the operator left', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client, `/guides/binance/edit?return=${RETURN}`);
    await screen.findByRole('alert');

    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));

    expect(where()).toBe('/strategies/bot-1/start?exchange=binance&step=3');
  });

  it('sends a person whose email is not verified to verify it', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderApp(
      <Routes>
        <Route path="/guides/:exchange/edit" element={<GuideEditPage />} />
        <Route path="/verify-email" element={<p>verify page</p>} />
      </Routes>,
      { route: '/guides/binance/edit', botsClient: client },
    );

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  describe('the page of one step (?step=)', () => {
    const stepRoute = (id: string, query = `&return=${RETURN}`) =>
      `/guides/binance/edit?step=${id}${query}`;

    it('opens only the step that was named, already open, with its number in the title and the focus on its field', async () => {
      renderPage(guideClient(), stepRoute('s2'));

      expect(await screen.findByRole('heading', TITLE_OF_STEP_2)).toBeInTheDocument();
      expect(await screen.findByLabelText('כותרת שלב 2')).toHaveValue('יצירת מפתח');
      expect(screen.getByLabelText('פסקה (פריט 1 בשלב 2)')).toHaveValue('לוחצים על יצירה.');
      // Nothing of the list: no other step, no way to add one, no move or delete of steps.
      expect(screen.queryByLabelText('כותרת שלב 1')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'הוספת שלב' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /עריכת השלב \(שלב/ })).not.toBeInTheDocument();
    });

    it('saves that step alone, against the version it was opened at, and goes back to the guide the operator left', async () => {
      const client = guideClient();
      renderPage(client, stepRoute('s2'));
      await screen.findByRole('heading', TITLE_OF_STEP_2);

      await userEvent.type(await screen.findByLabelText('כותרת שלב 2'), ' (ערוך)');
      await userEvent.click(screen.getByRole('button', { name: 'שמירת השלב' }));

      expect(client.admin.saveGuide).toHaveBeenCalledTimes(1);
      expect(client.admin.saveGuide).toHaveBeenCalledWith('binance', {
        expectedVersion: 4,
        steps: [STEPS[0], { ...STEPS[1], title: 'יצירת מפתח (ערוך)' }],
      });
      expect(await screen.findByTestId('where')).toHaveTextContent(RETURN_PATH);
      expect(where()).toBe(RETURN_PATH);
    });

    it('goes back at once on a cancel with nothing changed, and writes nothing', async () => {
      const client = guideClient();
      renderPage(client, stepRoute('s1'));
      await screen.findByLabelText('כותרת שלב 1');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      expect(where()).toBe(RETURN_PATH);
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('asks before a cancel that would throw changes away, and goes back only after the answer', async () => {
      const client = guideClient();
      renderPage(client, stepRoute('s1'));
      await userEvent.type(await screen.findByLabelText('כותרת שלב 1'), ' (ערוך)');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
      expect(await screen.findByRole('alertdialog', { name: 'לבטל את השינויים?' })).toBeVisible();
      expect(screen.queryByTestId('where')).toBeNull();

      await userEvent.click(screen.getByRole('button', { name: 'ביטול השינויים' }));

      expect(await screen.findByTestId('where')).toHaveTextContent(RETURN_PATH);
      expect(client.admin.saveGuide).not.toHaveBeenCalled();
    });

    it('goes to the strategies when it was opened with no way back', async () => {
      renderPage(guideClient(), stepRoute('s1', ''));
      await screen.findByLabelText('כותרת שלב 1');

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      expect(where()).toBe('/strategies');
    });

    it('says the step is not there, offers the whole editor, and opens nothing, when the id names no step', async () => {
      const client = guideClient();
      renderPage(client, stepRoute('gone'));

      expect(
        await screen.findByRole('heading', { level: 1, name: 'עריכת המדריך ל-Binance' }),
      ).toBeInTheDocument();
      expect(screen.getByText('השלב הזה לא נמצא במדריך. ייתכן שהוסר.')).toBeVisible();
      const whole = screen.getByRole('link', { name: 'לעריכת כל המדריך' });
      expect(new URL(whole.getAttribute('href') ?? '', 'https://site.test').search).toBe(
        `?return=${RETURN}`,
      );
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(client.admin.saveGuide).not.toHaveBeenCalled();

      await userEvent.click(whole);

      // Without the step in the address it is the list of every step.
      expect(await screen.findByRole('button', { name: 'עריכת השלב (שלב 1)' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'עריכת השלב (שלב 2)' })).toBeVisible();
    });

    it('is the list, not a step, when the only `step` in the address is the flow’s own, inside the way back', async () => {
      renderPage(guideClient(), `/guides/binance/edit?return=${RETURN}`);

      expect(await screen.findByRole('button', { name: 'עריכת השלב (שלב 1)' })).toBeVisible();
      expect(screen.queryByText('השלב הזה לא נמצא במדריך. ייתכן שהוסר.')).not.toBeInTheDocument();
    });

    it('shows that the step is gone after the current version is loaded, when someone removed it in the meantime', async () => {
      const client = guideClient();
      client.admin.saveGuide.mockRejectedValue(new ApiError(409, 'GUIDE_VERSION_CONFLICT', 'x'));
      renderPage(client, stepRoute('s2'));
      await userEvent.type(await screen.findByLabelText('כותרת שלב 2'), ' (ערוך)');
      await userEvent.click(screen.getByRole('button', { name: 'שמירת השלב' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('שונה בינתיים על ידי מישהו אחר');

      client.getGuide.mockResolvedValue(sampleGuide({ version: 5, steps: [STEPS[0]!] }));
      await userEvent.click(screen.getByRole('button', { name: 'טעינת הגרסה העדכנית' }));

      expect(await screen.findByText('השלב הזה לא נמצא במדריך. ייתכן שהוסר.')).toBeVisible();
      expect(screen.queryByLabelText('כותרת שלב 2')).not.toBeInTheDocument();
    });
  });
});
