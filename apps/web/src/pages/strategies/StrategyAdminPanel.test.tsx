import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildAlertMessage } from '@app/shared';
import { Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AdminBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { expectAvailable, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleAdminBot } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StrategyDetailPage } from './StrategyDetailPage.js';
import { waitForLoaded } from '../../test/loading.js';

// The panel lives on the strategy's own page, so it is exercised the way an admin meets it.
const renderAsAdmin = (botsClient = createFakeBotsClient(), route = '/strategies/bot-1') => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(
    sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
  );
  renderApp(
    <Routes>
      <Route path="/strategies" element={<p>strategies list page</p>} />
      <Route path="/strategies/:id" element={<StrategyDetailPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route, botsClient, client },
  );
  return botsClient;
};

/** The question that a press opened: the shared dialog, named for the act. */
const dialogOf = (name: RegExp | string) => screen.getByRole('alertdialog', { name });

const deferredBot = () => {
  let resolve!: (bot: AdminBot) => void;
  const promise = new Promise<AdminBot>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

describe('the admin panel on a strategy page', () => {
  it('appears only for an admin, who loads the strategy through the admin API', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', key: 'btc-1d-s1' }));
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 2, name: 'ניהול' })).toBeInTheDocument();
    expect(screen.getByText('btc-1d-s1')).toBeInTheDocument();
    expect(client.getBot).not.toHaveBeenCalled();
  });

  it('shows a draft to its admin with no start button, and publishes it', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.changeBotStatus.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'active' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.queryByRole('link', { name: 'להתחיל לסחור' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'פרסום' }));

    expect(client.admin.changeBotStatus).toHaveBeenCalledWith('bot-1', 'active');
    expect(await screen.findByRole('link', { name: 'להתחיל לסחור' })).toBeInTheDocument();
    expect(screen.getAllByText('פעילה').length).toBeGreaterThan(0);
  });

  it('switches an active strategy off only after confirming, and warns who is told', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    client.admin.changeBotStatus.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'paused' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'השבתה' }));
    expect(client.admin.changeBotStatus).not.toHaveBeenCalled();
    const dialog = dialogOf(/להשבית את האסטרטגיה/);
    expect(within(dialog).getByRole('button', { name: 'ביטול' })).toHaveFocus();
    expect(dialog).toHaveTextContent('יופסקו אוטומטית');
    expect(dialog).toHaveTextContent('רק המשתמשים יוכלו להפעיל');
    // What happens to open positions is the serious zone's sentence, and the button is the thick outline, never red.
    expect(within(dialog).getByRole('note')).toHaveTextContent('פוזיציות פתוחות');
    const confirm = within(dialog).getByRole('button', { name: 'השבתת האסטרטגיה' });
    expect(confirm.className).not.toContain('bg-danger');

    await userEvent.click(confirm);

    expect(client.admin.changeBotStatus).toHaveBeenCalledWith('bot-1', 'paused');
    expect(await screen.findByRole('button', { name: 'הפעלה' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'להתחיל לסחור' })).not.toBeInTheDocument();
    expect(screen.getAllByText('לא פעילה').length).toBeGreaterThan(0);
    // The button that opened the question has gone ("השבתה" became "הפעלה"): the focus is on the heading of the section, not lost.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'סטטוס' })).toHaveFocus());
  });

  it('backs out of switching off without touching the strategy', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'השבתה' }));
    await userEvent.click(within(dialogOf(/להשבית/)).getByRole('button', { name: 'ביטול' }));

    expect(client.admin.changeBotStatus).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    // The question closed on the button that opened it: the focus goes back there.
    expect(screen.getByRole('button', { name: 'השבתה' })).toHaveFocus();
  });

  it('keeps the question open and says why when switching off is refused, and drops the message when the question is closed', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    client.admin.changeBotStatus.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'השבתה' }));
    const dialog = dialogOf(/להשבית/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'השבתת האסטרטגיה' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('משהו השתבש');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ביטול' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('switches an inactive strategy back on without a confirmation', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'paused' }));
    client.admin.changeBotStatus.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'active' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'הפעלה' }));

    expect(client.admin.changeBotStatus).toHaveBeenCalledWith('bot-1', 'active');
  });

  it('never offers retiring a strategy - only active / not active', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.queryByText(/הוצאה משימוש/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /הוצאה/ })).not.toBeInTheDocument();
  });

  it('deletes a draft only after confirming, then returns to the strategies', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הטיוטה' }));
    expect(client.admin.deleteBot).not.toHaveBeenCalled();
    const dialog = dialogOf(/למחוק את הטיוטה/);
    expect(within(dialog).getByRole('button', { name: 'ביטול' })).toHaveFocus();
    // Red is for deleting: the confirming button is the filled red one, with the trash.
    const red = within(dialog).getByRole('button', { name: 'מחיקת הטיוטה' });
    expect(red.className).toContain('bg-danger');

    await userEvent.click(red);

    expect(client.admin.deleteBot).toHaveBeenCalledWith('bot-1');
    expect(await screen.findByText('strategies list page')).toBeInTheDocument();
  });

  it('backs out of deleting a draft without touching it', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הטיוטה' }));
    await userEvent.click(
      within(dialogOf(/למחוק את הטיוטה/)).getByRole('button', { name: 'ביטול' }),
    );

    expect(client.admin.deleteBot).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'מחיקת הטיוטה' })).toHaveFocus();
  });

  it('shows why deleting failed and stays on the strategy', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.deleteBot.mockRejectedValue(new ApiError(409, 'BOT_NOT_DRAFT', 'x'));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הטיוטה' }));
    const dialog = dialogOf(/למחוק את הטיוטה/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'מחיקת הטיוטה' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'אפשר למחוק רק אסטרטגיה שעדיין בטיוטה',
    );
    expect(screen.queryByText('strategies list page')).not.toBeInTheDocument();
  });

  it.each(['active', 'paused', 'retired'] as const)(
    'offers no delete for a strategy that is %s - it may have users and history',
    async (status) => {
      const client = createFakeBotsClient();
      client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status }));
      renderAsAdmin(client);
      await waitForLoaded();

      expect(screen.queryByRole('button', { name: 'מחיקת הטיוטה' })).not.toBeInTheDocument();
    },
  );

  it('leaves a retired strategy read-only', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'retired' }));
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.getByText('אסטרטגיה שהוצאה משימוש אינה ניתנת לעריכה.')).toBeInTheDocument();
    expect(screen.queryByLabelText('שם')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /פרסום|הפעלה|השבתה/ })).not.toBeInTheDocument();
  });

  it('saves edits and shows the new name at once', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.updateBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', name: 'שם חדש' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();

    const nameField = screen.getByLabelText('שם');
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'שם חדש');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(client.admin.updateBot).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('heading', { level: 1, name: 'שם חדש' })).toBeInTheDocument();
  });

  it('sends empty descriptions when the admin clears them, so they really are cleared', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(
      sampleAdminBot({
        id: 'bot-1',
        status: 'draft',
        shortDescription: 'תיאור קצר ישן',
        description: 'תיאור מלא ישן',
      }),
    );
    client.admin.updateBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.clear(screen.getByLabelText('תיאור קצר'));
    await userEvent.clear(screen.getByLabelText('תיאור מלא'));
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(client.admin.updateBot).toHaveBeenCalledTimes(1));
    expect(client.admin.updateBot).toHaveBeenCalledWith(
      'bot-1',
      expect.objectContaining({ shortDescription: '', description: '' }),
    );
  });

  it('rotates the webhook secret only after confirming', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1' }));
    client.admin.rotateBotSecret.mockResolvedValue({
      bot: sampleAdminBot({ id: 'bot-1' }),
      webhookSecret: 'n3w-s3cr3t',
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'החלפת הסוד' }));
    expect(client.admin.rotateBotSecret).not.toHaveBeenCalled();
    const dialog = dialogOf('להחליף את סוד ה-webhook?');
    expect(dialog).toHaveTextContent('הסוד הקודם יפסיק לעבוד מיד.');
    // Replacing is not deleting: the thick outline, and no trash.
    const confirm = within(dialog).getByRole('button', { name: 'החלפת הסוד' });
    expect(confirm.className).not.toContain('bg-danger');

    await userEvent.click(confirm);

    expect(client.admin.rotateBotSecret).toHaveBeenCalledWith('bot-1');
    expect(await screen.findByText('n3w-s3cr3t')).toBeInTheDocument();
    // The secret is shown once: the focus goes to the notice that says so, and the copy button is beside it.
    await waitFor(() => expect(screen.getByText(/מוצג פעם אחת בלבד/)).toHaveFocus());
    expect(screen.getByRole('button', { name: 'העתקה: הסוד' })).toBeInTheDocument();
    // The message to paste in TradingView comes with the new secret, for the strategy's own key.
    const message = buildAlertMessage('btc-1d-strategy-1', 'n3w-s3cr3t');
    expect(screen.getByText(message, { normalizer: (text) => text })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'העתקה: ההודעה' }));
    expect(writeText).toHaveBeenCalledWith(message);
  });

  it('blocks the switch-off confirmation while a save is in flight', async () => {
    const client = createFakeBotsClient();
    const save = deferredBot();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    client.admin.updateBot.mockReturnValue(save.promise);
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expectUnavailable(screen.getByRole('button', { name: 'השבתה' }));

    save.resolve(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    await waitFor(() => expectAvailable(screen.getByRole('button', { name: 'השבתה' })));
  });

  it('blocks saving while a status change is in flight', async () => {
    const client = createFakeBotsClient();
    const change = deferredBot();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.changeBotStatus.mockReturnValue(change.promise);
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'פרסום' }));

    expectUnavailable(screen.getByRole('button', { name: 'שמירה' }));

    change.resolve(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    await waitFor(() => expectAvailable(screen.getByRole('button', { name: 'שמירה' })));
  });

  it('shows why a status change failed', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.changeBotStatus.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'פרסום' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
  });

  it('redirects to /verify-email when a status change reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.changeBotStatus.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'פרסום' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('says under the symbol field that the exchange does not trade the new one, until a save goes through', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.updateBot
      .mockRejectedValueOnce(new ApiError(409, 'SYMBOL_NOT_LISTED', 'x'))
      .mockResolvedValueOnce(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();
    const symbol = screen.getByLabelText('סימבול');

    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(symbol).toHaveFocus());
    expect(symbol).toHaveAccessibleDescription(/הבורסה לא סוחרת כרגע בסימבול הזה/);

    // The same symbol again, and this time the exchange trades it: nothing of the refusal stays.
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(symbol).toBeValid());
    expect(screen.queryByText(/הבורסה לא סוחרת/)).not.toBeInTheDocument();
  });

  it('says why publishing was refused, and drops it once a corrected symbol is saved', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.changeBotStatus.mockRejectedValue(new ApiError(409, 'SYMBOL_NOT_LISTED', 'x'));
    client.admin.updateBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'פרסום' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('הבורסה לא סוחרת כרגע בסימבול הזה');

    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(screen.queryByText(/הבורסה לא סוחרת/)).not.toBeInTheDocument());
  });

  it('redirects to /verify-email when saving reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.updateBot.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});

describe('the admin panel across strategies', () => {
  it('never carries unsaved edits from one strategy onto another', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockImplementation(async (id) =>
      sampleAdminBot({ id, name: id === 'bot-1' ? 'אחת' : 'שתיים', status: 'draft' }),
    );
    const Hop = () => {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate('/strategies/bot-2')}>
          hop
        </button>
      );
    };
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    renderApp(
      <Routes>
        <Route
          path="/strategies/:id"
          element={
            <>
              <StrategyDetailPage />
              <Hop />
            </>
          }
        />
      </Routes>,
      { route: '/strategies/bot-1', botsClient: client, client: auth },
    );
    await waitForLoaded();

    const nameField = screen.getByLabelText('שם');
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'ערוך ולא נשמר');
    await userEvent.click(screen.getByRole('button', { name: 'hop' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'שתיים' })).toBeInTheDocument();
    expect(screen.getByLabelText('שם')).toHaveValue('שתיים');
    expect(client.admin.updateBot).not.toHaveBeenCalled();
  });
});

/** What a page may carry, as the design has it (docs/design/trading.md, round 4): the filled buttons of the panel. */
const filledInPanel = () => {
  const panel = screen.getByRole('region', { name: 'ניהול' });
  return [...panel.querySelectorAll<HTMLElement>('button, a')].filter(
    (element) =>
      /\bbg-(cta|danger)\b/.test(element.className) &&
      element.closest('dialog:not([open])') === null,
  );
};

describe('the admin panel - the new look (docs/design/trading.md, round 4)', () => {
  it('has no filled button in it, on any state: publish, switch on, save and rotate are outlines', async () => {
    for (const status of ['draft', 'active', 'paused'] as const) {
      const client = createFakeBotsClient();
      client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status }));
      const view = renderAsAdmin(client);
      expect(view).toBe(client);
      await waitForLoaded();

      expect(filledInPanel()).toEqual([]);
      for (const name of ['שמירה', 'החלפת הסוד']) {
        expect(screen.getByRole('button', { name }).className).toContain('border-line-strong');
      }
      cleanup();
    }
  });

  it('is one card with four sections on a draft and three on the others, each named by its heading', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();

    const panel = screen.getByRole('region', { name: 'ניהול' });
    for (const name of ['סטטוס', 'עריכת פרטים', 'סוד ה-webhook', 'מחיקת טיוטה']) {
      expect(within(panel).getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('holds the form with aria-disabled and read-only fields while it saves, never disabled', async () => {
    const client = createFakeBotsClient();
    const save = deferredBot();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.updateBot.mockReturnValue(save.promise);
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(screen.getByLabelText('שם')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'שמירה' })).toHaveAttribute('aria-disabled', 'true');
    expect(document.querySelector('main [disabled]')).toBeNull();
    save.resolve(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
  });
});

describe('the admin panel - the time frame (docs/design/trading.md, round 4: "The time frame: a select with an editable list")', () => {
  const timeframeSelect = () => screen.getByRole('combobox', { name: 'טווח זמן' });

  it('is a select of the list the operator keeps, on the strategy’s own value', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', timeframe: '4h' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();

    await screen.findByRole('option', { name: 'שעה · 1h' });
    expect(timeframeSelect().tagName).toBe('SELECT');
    expect(timeframeSelect()).toHaveValue('4h');
  });

  it('saves a time frame chosen from the list, as TradingView writes it', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', timeframe: '1D' }),
    );
    client.admin.updateBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', timeframe: '1h' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();
    await screen.findByRole('option', { name: 'שעה · 1h' });

    await userEvent.selectOptions(timeframeSelect(), '1h');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(client.admin.updateBot).toHaveBeenCalledTimes(1));
    expect(client.admin.updateBot).toHaveBeenCalledWith(
      'bot-1',
      expect.objectContaining({ timeframe: '1h' }),
    );
  });

  it('keeps a value that the list does not offer, marked, and saves the strategy with it unchanged', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', timeframe: '2h' }),
    );
    client.admin.updateBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', timeframe: '2h', name: 'שם אחר' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();

    expect(await screen.findByRole('option', { name: 'שעתיים · 2h · לא ברשימה' })).toBeVisible();
    expect(timeframeSelect()).toHaveValue('2h');
    await userEvent.type(screen.getByLabelText('שם'), ' חדש');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(client.admin.updateBot).toHaveBeenCalledTimes(1));
    expect(client.admin.updateBot).toHaveBeenCalledWith(
      'bot-1',
      expect.objectContaining({ timeframe: '2h' }),
    );
  });

  it('does not change the strategy when the value it holds is removed from the list: it stays, marked', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', timeframe: '1h' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();
    await screen.findByRole('option', { name: 'שעה · 1h' });

    await userEvent.click(screen.getByRole('button', { name: 'עריכת הרשימה' }));
    await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));
    await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

    expect(await screen.findByRole('option', { name: 'שעה · 1h · לא ברשימה' })).toBeVisible();
    expect(timeframeSelect()).toHaveValue('1h');
    expect(client.admin.updateBot).not.toHaveBeenCalled();
  });

  it('opens the editor of the list as an h4 inside the panel, below its sections', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();
    await screen.findByRole('option', { name: 'שעה · 1h' });

    await userEvent.click(screen.getByRole('button', { name: 'עריכת הרשימה' }));

    expect(screen.getByRole('heading', { level: 4, name: 'רשימת טווחי הזמן' })).toBeVisible();
    expect(screen.queryByRole('heading', { level: 2, name: 'רשימת טווחי הזמן' })).toBeNull();
  });

  it('asks to choose when the choice is emptied, and does not save', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', timeframe: '1D' }),
    );
    renderAsAdmin(client);
    await waitForLoaded();
    await screen.findByRole('option', { name: 'שעה · 1h' });

    await userEvent.selectOptions(timeframeSelect(), '');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(timeframeSelect()).toHaveAccessibleDescription('נא לבחור טווח זמן');
    expect(timeframeSelect()).toHaveFocus();
    expect(client.admin.updateBot).not.toHaveBeenCalled();
  });
});
