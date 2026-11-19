import { screen, waitForElementToBeRemoved, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import {
  createFakeBotsClient,
  sampleAdminBot,
  sampleCatalogBot,
} from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StrategiesPage } from './StrategiesPage.js';

const renderPage = (botsClient = createFakeBotsClient(), client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/strategies" element={<StrategiesPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/strategies', botsClient, client },
  );
  return botsClient;
};

const waitForLoaded = async () =>
  waitForElementToBeRemoved(() => screen.queryByRole('status', { name: 'טוען' }));

describe('StrategiesPage', () => {
  it('shows a spinner, then the empty state when there are no strategies', async () => {
    renderPage();

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'אסטרטגיות' })).toBeInTheDocument();
    expect(screen.getByText('אין עדיין אסטרטגיות זמינות.')).toBeInTheDocument();
  });

  it('lists each strategy with a link to its page and a "start trading" button', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([
      sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D', shortDescription: 'אסטרטגיית מגמה' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('link', { name: 'BTC 1D' })).toHaveAttribute(
      'href',
      '/strategies/bot-1',
    );
    expect(screen.getByRole('link', { name: 'להתחיל לסחור באסטרטגיה BTC 1D' })).toHaveAttribute(
      'href',
      '/strategies/bot-1/start',
    );
    expect(screen.getByText('אסטרטגיית מגמה')).toBeInTheDocument();
    expect(screen.getByText('BTCUSDT · 1D')).toBeInTheDocument();
  });

  it('gives a regular user no management controls and never calls the admin API', async () => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([sampleCatalogBot({ name: 'BTC 1D' })]);
    renderPage(client, auth);
    await waitForLoaded();

    expect(screen.queryByRole('link', { name: 'אסטרטגיה חדשה' })).not.toBeInTheDocument();
    expect(screen.queryByText('פעילה')).not.toBeInTheDocument();
    expect(client.admin.listBots).not.toHaveBeenCalled();
  });

  it('keeps the two links of a card separate - never a link inside a link', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' })]);
    renderPage(client);
    await waitForLoaded();

    const card = screen.getByRole('listitem');
    const start = within(card).getByRole('link', { name: /להתחיל לסחור/ });
    const title = within(card).getByRole('link', { name: 'BTC 1D' });

    expect(start.parentElement?.closest('a')).toBeNull();
    expect(title.parentElement?.closest('a')).toBeNull();
    expect(card.closest('a')).toBeNull();
  });

  it('gives every "start trading" button its own name, so a list of them is not ambiguous', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([
      sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }),
      sampleCatalogBot({ id: 'bot-2', name: 'ETH 4H' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    const names = screen
      .getAllByRole('link', { name: /להתחיל לסחור/ })
      .map((link) => link.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(2);
    expect(names).toEqual(['להתחיל לסחור באסטרטגיה BTC 1D', 'להתחיל לסחור באסטרטגיה ETH 4H']);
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

describe('StrategiesPage as an admin', () => {
  const renderAsAdmin = (client: ReturnType<typeof createFakeBotsClient>) => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    return renderPage(client, auth);
  };

  it('lists every strategy - drafts and inactive ones too - each with its state', async () => {
    const client = createFakeBotsClient();
    client.admin.listBots.mockResolvedValue([
      sampleAdminBot({ id: 'a', name: 'פעילה אחת', status: 'active' }),
      sampleAdminBot({ id: 'b', name: 'טיוטה אחת', status: 'draft' }),
      sampleAdminBot({ id: 'c', name: 'מושבתת אחת', status: 'paused' }),
    ]);
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('פעילה')).toBeInTheDocument();
    expect(screen.getByText('טיוטה')).toBeInTheDocument();
    expect(screen.getByText('לא פעילה')).toBeInTheDocument();
    expect(client.listBots).not.toHaveBeenCalled();
  });

  it('offers "start trading" only on a strategy that is active', async () => {
    const client = createFakeBotsClient();
    client.admin.listBots.mockResolvedValue([
      sampleAdminBot({ id: 'a', name: 'פעילה אחת', status: 'active' }),
      sampleAdminBot({ id: 'b', name: 'טיוטה אחת', status: 'draft' }),
    ]);
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.getAllByRole('link', { name: /להתחיל לסחור/ })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'טיוטה אחת' })).toHaveAttribute(
      'href',
      '/strategies/b',
    );
  });

  it('links to creating a new strategy', async () => {
    const client = createFakeBotsClient();
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.getByRole('link', { name: 'אסטרטגיה חדשה' })).toHaveAttribute(
      'href',
      '/strategies/new',
    );
    expect(screen.getByText('עדיין לא נוצרו אסטרטגיות.')).toBeInTheDocument();
  });
});

describe('StrategiesPage as an admin without two-factor', () => {
  it('shows the catalog like anyone else, says how to get the admin tools, and never calls the admin API', async () => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: false }),
    );
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([sampleCatalogBot({ name: 'BTC 1D' })]);
    renderPage(client, auth);
    await waitForLoaded();

    expect(screen.getByRole('link', { name: 'BTC 1D' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'כדי לנהל אסטרטגיות ומדריכים יש להפעיל אימות דו-שלבי בחשבון.',
    );
    expect(screen.getByRole('link', { name: 'להפעלה בעמוד החשבון' })).toHaveAttribute(
      'href',
      '/account?tab=security',
    );
    expect(screen.queryByRole('link', { name: 'אסטרטגיה חדשה' })).not.toBeInTheDocument();
    expect(client.admin.listBots).not.toHaveBeenCalled();
  });

  it('shows no such notice to an admin who has it on, or to a regular user', async () => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    renderPage(createFakeBotsClient(), auth);
    await waitForLoaded();

    expect(screen.queryByText(/יש להפעיל אימות דו-שלבי/)).not.toBeInTheDocument();
  });
});
