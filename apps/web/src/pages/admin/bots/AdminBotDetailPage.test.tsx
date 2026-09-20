import { screen, waitFor, waitForElementToBeRemoved } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../api/http.js';
import { createFakeBotsClient, sampleAdminBot } from '../../../test/fakeBotsClient.js';
import { renderApp } from '../../../test/render.js';
import { AdminBotDetailPage } from './AdminBotDetailPage.js';

const renderPage = (botsClient = createFakeBotsClient(), route = '/admin/bots/bot-1') => {
  renderApp(
    <Routes>
      <Route path="/admin/bots" element={<p>admin bots list page</p>} />
      <Route path="/admin/bots/:id" element={<AdminBotDetailPage />} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

describe('AdminBotDetailPage', () => {
  it('shows a spinner, then the bot', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderPage(client);

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'BTC 1D' })).toBeInTheDocument();
  });

  it('shows "not found" for an unknown bot', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
    renderPage(client);

    expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
  });

  it('saves edits to the bot', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.updateBot.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'draft', name: 'שם חדש' }),
    );
    renderPage(client);
    await waitForLoaded();

    const nameField = screen.getByLabelText('שם');
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'שם חדש');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    await waitFor(() => expect(client.admin.updateBot).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('heading', { level: 1, name: 'שם חדש' })).toBeInTheDocument();
  });

  it('activates a draft bot', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    client.admin.changeBotStatus.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'active' }),
    );
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'הפעלה' }));

    expect(client.admin.changeBotStatus).toHaveBeenCalledWith('bot-1', 'active');
    expect(await screen.findAllByText('פעיל')).not.toHaveLength(0);
  });

  it('retires a bot only after confirming', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    client.admin.changeBotStatus.mockResolvedValue(
      sampleAdminBot({ id: 'bot-1', status: 'retired' }),
    );
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'הוצאה משימוש' }));
    expect(client.admin.changeBotStatus).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'כן, להוציא משימוש' }));

    expect(client.admin.changeBotStatus).toHaveBeenCalledWith('bot-1', 'retired');
    expect(
      await screen.findByText('בוט שהוצא משימוש הוא סופי ולא ניתן להזיז אותו שוב.'),
    ).toBeInTheDocument();
  });

  it('hides the edit form for a retired bot', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'retired' }));
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('בוט שהוצא משימוש אינו ניתן לעריכה.')).toBeInTheDocument();
    expect(screen.queryByLabelText('שם')).not.toBeInTheDocument();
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

    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'החלפת הסוד' }));
    expect(client.admin.rotateBotSecret).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'כן, להחליף' }));

    expect(client.admin.rotateBotSecret).toHaveBeenCalledWith('bot-1');
    expect(await screen.findByText('n3w-s3cr3t')).toBeInTheDocument();
  });

  it('deletes a draft only after confirming, then returns to the list', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'draft' }));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת הטיוטה' }));
    expect(client.admin.deleteBot).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    expect(client.admin.deleteBot).toHaveBeenCalledWith('bot-1');
    expect(await screen.findByText('admin bots list page')).toBeInTheDocument();
  });

  it('offers no delete action for a bot that was ever active', async () => {
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue(sampleAdminBot({ id: 'bot-1', status: 'active' }));
    renderPage(client);
    await waitForLoaded();

    expect(screen.queryByRole('button', { name: 'מחיקת הטיוטה' })).not.toBeInTheDocument();
  });
});
