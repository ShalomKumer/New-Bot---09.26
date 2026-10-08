import { screen, waitFor, waitForElementToBeRemoved } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AdminBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { expectAvailable, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleAdminBot } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StrategyDetailPage } from './StrategyDetailPage.js';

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

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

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
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();
    expect(screen.getByText(/יופסקו אוטומטית/)).toBeInTheDocument();
    expect(screen.getByText(/רק המשתמשים יוכלו להפעיל/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'כן, להשבית' }));

    expect(client.admin.changeBotStatus).toHaveBeenCalledWith('bot-1', 'paused');
    expect(await screen.findByRole('button', { name: 'הפעלה' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'להתחיל לסחור' })).not.toBeInTheDocument();
    expect(screen.getAllByText('לא פעילה').length).toBeGreaterThan(0);
  });

  it('backs out of switching off without touching the strategy', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'השבתה' }));
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

    expect(client.admin.changeBotStatus).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'השבתה' })).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    expect(client.admin.deleteBot).toHaveBeenCalledWith('bot-1');
    expect(await screen.findByText('strategies list page')).toBeInTheDocument();
  });

  it('backs out of deleting a draft without touching it', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הטיוטה' }));
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

    expect(client.admin.deleteBot).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'מחיקת הטיוטה' })).toBeInTheDocument();
  });

  it('shows why deleting failed and stays on the strategy', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.deleteBot.mockRejectedValue(new ApiError(409, 'BOT_NOT_DRAFT', 'x'));
    renderAsAdmin(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הטיוטה' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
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

    await userEvent.click(screen.getByRole('button', { name: 'כן, להחליף' }));

    expect(client.admin.rotateBotSecret).toHaveBeenCalledWith('bot-1');
    expect(await screen.findByText('n3w-s3cr3t')).toBeInTheDocument();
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
