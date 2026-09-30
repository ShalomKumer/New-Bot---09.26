import { screen, waitForElementToBeRemoved } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../api/http.js';
import { createFakeBotsClient, sampleAdminBot } from '../../../test/fakeBotsClient.js';
import { renderApp } from '../../../test/render.js';
import { AdminBotsListPage } from './AdminBotsListPage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/admin/bots" element={<AdminBotsListPage />} />
      <Route path="/admin/bots/new" element={<p>new bot page</p>} />
      <Route path="/admin/bots/:id" element={<p>bot detail page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/admin/bots', botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

describe('AdminBotsListPage', () => {
  it('shows a spinner, then the empty state when there are no bots', async () => {
    renderPage();

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByText('עדיין לא נוצרו בוטים.')).toBeInTheDocument();
  });

  it('lists bots of every status with a link to each and to creating a new one', async () => {
    const client = createFakeBotsClient();
    client.admin.listBots.mockResolvedValue([
      sampleAdminBot({ id: 'bot-1', name: 'BTC 1D', key: 'btc-1d', status: 'draft' }),
      sampleAdminBot({ id: 'bot-2', name: 'ETH 4H', key: 'eth-4h', status: 'retired' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('link', { name: /BTC 1D/ })).toHaveAttribute(
      'href',
      '/admin/bots/bot-1',
    );
    expect(screen.getByText('טיוטה')).toBeInTheDocument();
    expect(screen.getByText('הוצא משימוש')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'בוט חדש' })).toHaveAttribute(
      'href',
      '/admin/bots/new',
    );
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.admin.listBots.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('shows a generic error when the list cannot be loaded', async () => {
    const client = createFakeBotsClient();
    client.admin.listBots.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client);
    await waitForLoaded();

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
  });
});
