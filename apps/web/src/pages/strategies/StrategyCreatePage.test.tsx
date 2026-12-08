import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildAlertMessage } from '@app/shared';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleAdminBot } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StrategyCreatePage } from './StrategyCreatePage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/strategies/new" element={<StrategyCreatePage />} />
      <Route path="/strategies/:id" element={<p>strategy page</p>} />
      <Route path="/strategies" element={<p>strategies page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/strategies/new', botsClient },
  );
  return botsClient;
};

const fields = () => ({
  key: screen.getByLabelText('מזהה (key)'),
  name: screen.getByLabelText('שם'),
  symbol: screen.getByLabelText('סימבול'),
  timeframe: screen.getByRole('combobox', { name: 'טווח זמן' }),
  submit: screen.getByRole('button', { name: 'יצירת אסטרטגיה' }),
});

/** The select has its offer only once the list is in. */
const readyFields = async () => {
  await screen.findByRole('option', { name: '4 שעות · 4h' });
  return fields();
};

const fillValidForm = async () => {
  const f = await readyFields();
  await userEvent.type(f.key, 'btc-1d-strategy-1');
  await userEvent.type(f.name, 'BTC 1D · Strategy 1');
  await userEvent.type(f.symbol, 'BTCUSDT');
  await userEvent.selectOptions(f.timeframe, '1D');
  return f;
};

describe('StrategyCreatePage (docs/design/trading.md, round 4: "A new strategy")', () => {
  describe('the form', () => {
    it('is a page of its own with one h1, a way back to the strategies, and the fields in the design’s order', async () => {
      renderPage();
      await readyFields();

      expect(screen.getByRole('heading', { level: 1, name: 'אסטרטגיה חדשה' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'אסטרטגיות' })).toHaveAttribute(
        'href',
        '/strategies',
      );
      const order = [
        screen.getByLabelText('שם'),
        screen.getByLabelText('סימבול'),
        screen.getByRole('combobox', { name: 'טווח זמן' }),
        screen.getByLabelText('מזהה (key)'),
        screen.getByLabelText('תיאור קצר'),
        screen.getByLabelText('תיאור מלא'),
      ];
      order.slice(1).forEach((field, index) => {
        const before = order[index]!;
        expect(
          before.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      });
    });

    it('says which fields can stay empty, and what the identifier is for', async () => {
      renderPage();
      await readyFields();

      expect(screen.getByLabelText('תיאור קצר')).toHaveAccessibleDescription('לא חובה');
      expect(screen.getByLabelText('תיאור מלא')).toHaveAccessibleDescription('לא חובה');
      expect(screen.getByLabelText('מזהה (key)')).toHaveAccessibleDescription(
        'קבוע לאחר היצירה - זה מה ש-TradingView ישלח בכל התראה',
      );
    });

    it('offers the time frame as a select of the list the operator keeps, with the list’s editor under it', async () => {
      renderPage();
      const f = await readyFields();

      expect(f.timeframe.tagName).toBe('SELECT');
      expect(f.timeframe).toHaveValue('');
      expect(screen.getByRole('button', { name: 'עריכת הרשימה' })).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: 'עריכת הרשימה' }));
      expect(screen.getByRole('heading', { level: 2, name: 'רשימת טווחי הזמן' })).toBeVisible();
    });

    it('takes the full description as several lines, and sends them as typed', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockResolvedValue({
        bot: sampleAdminBot({ id: 'bot-1' }),
        webhookSecret: 's3cr3t',
      });
      renderPage(client);
      const f = await fillValidForm();

      const description = screen.getByLabelText('תיאור מלא');
      expect(description.tagName).toBe('TEXTAREA');
      await userEvent.type(description, 'שורה ראשונה{Enter}שורה שנייה');
      await userEvent.click(f.submit);

      await screen.findByText('s3cr3t');
      expect(client.admin.createBot).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'שורה ראשונה\nשורה שנייה' }),
      );
    });
  });

  describe('sending it', () => {
    it('does not create the strategy twice when Enter is pressed in a field while the first is in flight', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockReturnValue(new Promise(() => undefined));
      renderPage(client);
      const f = await fillValidForm();

      await userEvent.click(f.submit);
      await userEvent.type(f.name, '{Enter}{Enter}');

      expect(client.admin.createBot).toHaveBeenCalledTimes(1);
    });

    it('holds the form while it is sent: the fields read-only, the select aria-disabled, the button busy - and the focus stays', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockReturnValue(new Promise(() => undefined));
      renderPage(client);
      const f = await fillValidForm();
      f.name.focus();

      await userEvent.click(f.submit);

      expect(f.name).toHaveAttribute('readonly');
      expect(f.symbol).toHaveAttribute('readonly');
      expect(f.key).toHaveAttribute('readonly');
      expect(f.timeframe).toHaveAttribute('aria-disabled', 'true');
      expect(f.submit).toHaveAttribute('aria-busy', 'true');
      expect(f.submit).not.toBeDisabled();
      expect(f.name).not.toBeDisabled();
    });

    it('sends the chosen time frame as TradingView writes it, with no description when none was typed', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockResolvedValue({
        bot: sampleAdminBot({ id: 'bot-1' }),
        webhookSecret: 's3cr3t-webhook-value',
      });
      renderPage(client);
      const f = await fillValidForm();
      await userEvent.selectOptions(f.timeframe, '4h');

      await userEvent.click(f.submit);

      await screen.findByText('s3cr3t-webhook-value');
      expect(client.admin.createBot).toHaveBeenCalledWith({
        key: 'btc-1d-strategy-1',
        name: 'BTC 1D · Strategy 1',
        symbol: 'BTCUSDT',
        timeframe: '4h',
      });
    });
  });

  describe('a form that cannot be sent', () => {
    it('moves focus to the first field that needs fixing', async () => {
      renderPage();
      await readyFields();

      await userEvent.click(fields().submit);

      expect(fields().name).toHaveFocus();
    });

    it('refuses an empty submit without calling the API, and says what each field needs', async () => {
      const client = renderPage();
      await readyFields();

      await userEvent.click(fields().submit);

      const f = fields();
      expect(f.key).toHaveAccessibleDescription(expect.stringContaining('נא להזין מזהה'));
      expect(f.name).toHaveAccessibleDescription('נא להזין שם לאסטרטגיה');
      expect(f.symbol).toHaveAccessibleDescription(expect.stringContaining('נא להזין את הסימבול'));
      expect(f.timeframe).toHaveAccessibleDescription('נא לבחור טווח זמן');
      expect(client.admin.createBot).not.toHaveBeenCalled();
    });

    it('puts the focus on the select when only the time frame is missing', async () => {
      renderPage();
      const f = await readyFields();
      await userEvent.type(f.key, 'btc-1d-strategy-1');
      await userEvent.type(f.name, 'BTC 1D');
      await userEvent.type(f.symbol, 'BTCUSDT');

      await userEvent.click(f.submit);

      expect(f.timeframe).toBeInvalid();
      expect(f.timeframe).toHaveFocus();
    });

    it('clears the time frame’s error when one is chosen', async () => {
      renderPage();
      const f = await readyFields();
      await userEvent.click(f.submit);
      expect(f.timeframe).toBeInvalid();

      await userEvent.selectOptions(f.timeframe, '1h');

      expect(f.timeframe).toBeValid();
    });

    it('asks to choose a time frame again when the one that was chosen leaves the list', async () => {
      const client = renderPage();
      const f = await fillValidForm();
      await userEvent.selectOptions(f.timeframe, '1h');
      await userEvent.click(screen.getByRole('button', { name: 'עריכת הרשימה' }));
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));
      await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

      await waitFor(() => expect(fields().timeframe).toHaveValue(''));
      expect(within(screen.getByRole('main')).getByText(/הבחירה בטופס התנקתה/)).toBeVisible();
      await userEvent.click(fields().submit);

      expect(fields().timeframe).toHaveAccessibleDescription('נא לבחור טווח זמן');
      expect(client.admin.createBot).not.toHaveBeenCalled();
    });

    it('shows that the key is already taken, at the top of the form', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockRejectedValue(new ApiError(409, 'BOT_KEY_TAKEN', 'x'));
      renderPage(client);

      const f = await fillValidForm();
      await userEvent.click(f.submit);

      expect(await screen.findByRole('alert')).toHaveTextContent('כבר קיימת אסטרטגיה עם המזהה הזה');
    });

    it('says under the symbol field that the exchange does not trade it, and puts the focus there', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockRejectedValue(new ApiError(409, 'SYMBOL_NOT_LISTED', 'x'));
      renderPage(client);

      const f = await fillValidForm();
      await userEvent.click(f.submit);

      await waitFor(() => expect(f.symbol).toHaveFocus());
      expect(f.symbol).toBeInvalid();
      expect(f.symbol).toHaveAccessibleDescription(/הבורסה לא סוחרת כרגע בסימבול הזה/);
    });

    it('says at the top of the form that the exchange did not answer, and leaves the symbol unmarked', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot
        .mockRejectedValueOnce(new ApiError(409, 'SYMBOL_NOT_LISTED', 'x'))
        .mockRejectedValueOnce(new ApiError(409, 'EXCHANGE_NOT_ANSWERING', 'x'));
      renderPage(client);

      const f = await fillValidForm();
      await userEvent.click(f.submit);
      await waitFor(() => expect(f.symbol).toBeInvalid());
      await userEvent.click(f.submit);

      expect(await screen.findByText(/תקלה בקשר עם הבורסה/)).toBeVisible();
      expect(f.symbol).toBeValid();
    });

    it('redirects to /verify-email when creating reports an unverified email', async () => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderPage(client);

      const f = await fillValidForm();
      await userEvent.click(f.submit);

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });
  });

  describe('after it was made', () => {
    const create = async (secret = 's3cr3t-webhook-value') => {
      const client = createFakeBotsClient();
      client.admin.createBot.mockResolvedValue({
        bot: sampleAdminBot({ id: 'bot-1' }),
        webhookSecret: secret,
      });
      renderPage(client);
      const f = await fillValidForm();
      await userEvent.click(f.submit);
      return client;
    };

    it('says it is a draft, shows the webhook secret exactly once, and the focus goes to the new heading', async () => {
      await create();

      expect(await screen.findByText('s3cr3t-webhook-value')).toBeInTheDocument();
      const heading = screen.getByRole('heading', { level: 1, name: 'האסטרטגיה נוצרה' });
      expect(heading).toHaveFocus();
      expect(screen.getByText(/נוצרה בהצלחה, כטיוטה/)).toBeVisible();
      expect(
        screen.getByText('מוצג פעם אחת בלבד ולא ניתן לשחזר אותו - שמרו אותו עכשיו.'),
      ).toBeVisible();
      expect(screen.getAllByText('s3cr3t-webhook-value')).toHaveLength(1);
    });

    it('puts the secret in the serious zone’s mark, with a copy button that copies it', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      await create();

      const note = await screen.findByRole('note');
      expect(note).toHaveTextContent('s3cr3t-webhook-value');
      await userEvent.click(screen.getByRole('button', { name: 'העתקה: הסוד' }));
      expect(writeText).toHaveBeenCalledWith('s3cr3t-webhook-value');
    });

    it('goes to the strategy’s page by the one orange button', async () => {
      await create();

      await userEvent.click(await screen.findByRole('link', { name: 'למעבר לדף האסטרטגיה' }));

      expect(await screen.findByText('strategy page')).toBeInTheDocument();
    });

    it('shows the message to paste in TradingView, with the key and the secret in it, and a button that copies it', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      await create();

      await screen.findByText('s3cr3t-webhook-value');
      // The key is the one the server made the strategy with (`sampleAdminBot`), the secret the one shown above it.
      const message = buildAlertMessage('btc-1d-strategy-1', 's3cr3t-webhook-value');
      expect(screen.getByText('ההודעה להדבקה בהתראה ב-TradingView')).toBeVisible();
      expect(screen.getByText(message, { normalizer: (text) => text })).toBeVisible();
      expect(screen.getByText(/התראה על אינדיקטור|בהתראה על אינדיקטור/)).toBeVisible();

      await userEvent.click(screen.getByRole('button', { name: 'העתקה: ההודעה' }));
      expect(writeText).toHaveBeenCalledWith(message);
    });

    it('has two copy buttons, each named for what it copies', async () => {
      await create();

      await screen.findByText('s3cr3t-webhook-value');
      expect(screen.getByRole('button', { name: 'העתקה: הסוד' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'העתקה: ההודעה' })).toBeInTheDocument();
    });
  });
});
