import { screen, waitForElementToBeRemoved } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleCatalogBot } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { BotsCatalogPage } from './BotsCatalogPage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/bots" element={<BotsCatalogPage />} />
      <Route path="/bots/:id" element={<p>bot detail page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/bots', botsClient },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

describe('BotsCatalogPage', () => {
  it('shows a spinner, then the empty state when there are no bots', async () => {
    renderPage();

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByText('אין עדיין בוטים זמינים.')).toBeInTheDocument();
  });

  it('lists bots, each linking to its detail page', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([
      sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D', shortDescription: 'אסטרטגיית מגמה' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    const link = screen.getByRole('link', { name: /BTC 1D/ });
    expect(link).toHaveAttribute('href', '/bots/bot-1');
    expect(screen.getByText('אסטרטגיית מגמה')).toBeInTheDocument();
  });

  it('redirects to /verify-email when the API reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('shows a generic error when the catalog cannot be loaded', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client);
    await waitForLoaded();

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
  });
});
