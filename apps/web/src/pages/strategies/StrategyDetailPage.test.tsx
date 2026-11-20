import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleCatalogBot } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StrategyDetailPage } from './StrategyDetailPage.js';

const renderPage = (botsClient = createFakeBotsClient(), route = '/strategies/bot-1') => {
  renderApp(
    <Routes>
      <Route path="/strategies/:id" element={<StrategyDetailPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

// The status of the DNA's loading state arrives a tick after the page: see it first, then wait for it to go.
const loadingStatus = () => screen.queryByText('טוען', { selector: '[role="status"]' });
const waitForLoaded = async () => {
  await screen.findByText('טוען', { selector: '[role="status"]' });
  await waitFor(() => expect(loadingStatus()).not.toBeInTheDocument());
};

describe('StrategyDetailPage', () => {
  it('shows a spinner, then the strategy with the chips of what it trades and its start-trading button', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D', description: 'קונה נמוך, מוכר גבוה' }),
    );
    renderPage(client);

    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'BTC 1D' })).toBeInTheDocument();
    const chips = within(screen.getByRole('list', { name: 'פרטי האסטרטגיה' }));
    expect(chips.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'BTCUSDT',
      '1D',
      'Binance',
    ]);
    expect(screen.getByText('קונה נמוך, מוכר גבוה')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'להתחיל לסחור' })).toHaveAttribute(
      'href',
      '/strategies/bot-1/start',
    );
    expect(client.getBot).toHaveBeenCalledWith('bot-1');
  });

  it('keeps the same heading element from the loading to the strategy, so the focus a route change gave it is not lost', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderPage(client);

    const heading = screen.getByRole('heading', { level: 1, name: 'אסטרטגיה' });
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'BTC 1D' })).toBe(heading);
  });

  it('says what happens when the button is pressed (three steps) and the risk, with what the bot trades with', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderPage(client);
    await waitForLoaded();

    const what = screen.getByRole('region', { name: 'מה קורה כשלוחצים' });
    expect(within(what).getAllByRole('listitem')).toHaveLength(3);
    expect(within(what).getByRole('list')).toHaveAttribute('role', 'list');
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('אתם עלולים להפסיד את כל הכסף שבחשבון המסחר.');
    expect(note).toHaveTextContent('הבוט סוחר ב-100% מהיתרה שבתת-החשבון');
    expect(within(note).getByRole('link', { name: 'גילוי סיכונים' })).toHaveAttribute(
      'href',
      '/legal/risk',
    );
  });

  it('goes back to the strategies with a link', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByRole('link', { name: 'אסטרטגיות' })).toHaveAttribute('href', '/strategies');
  });

  it('keeps the line breaks the admin typed in the description', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(
      sampleCatalogBot({ id: 'bot-1', description: 'שורה ראשונה\nשורה שנייה' }),
    );
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText(/שורה ראשונה/)).toHaveClass('whitespace-pre-line');
  });

  it('gives a regular user no management panel and never calls the admin API', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderPage(client);
    await waitForLoaded();

    expect(screen.queryByRole('heading', { name: 'ניהול' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'השבתה' })).not.toBeInTheDocument();
    expect(client.admin.getBot).not.toHaveBeenCalled();
  });

  it('shows "not found" for a strategy the API refuses (inactive, draft or unknown)', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
    renderPage(client);

    expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
  });

  it('says that something went wrong, by the code, under the title, and tries again on a press', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    client.getBot.mockResolvedValueOnce(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderPage(client);

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
    expect(screen.getByRole('heading', { level: 1, name: 'אסטרטגיה' })).toBeInTheDocument();
    screen.getByRole('button', { name: 'נסו שוב' }).click();

    expect(await screen.findByRole('heading', { level: 1, name: 'BTC 1D' })).toBeInTheDocument();
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('offers no start button, no steps and no risk on a strategy that is not active (an operator reads it)', async () => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const client = createFakeBotsClient();
    client.admin.getBot.mockResolvedValue({
      ...sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D', status: 'draft' }),
      key: 'btc-1d',
      createdBy: 'u1',
      stats: { totalSignals: 0 },
      updatedAt: '2026-10-01T00:00:00.000Z',
    });
    renderApp(
      <Routes>
        <Route path="/strategies/:id" element={<StrategyDetailPage />} />
      </Routes>,
      { route: '/strategies/bot-1', botsClient: client, client: auth },
    );
    await screen.findByRole('heading', { name: 'ניהול' });

    expect(screen.queryByRole('link', { name: 'להתחיל לסחור' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'מה קורה כשלוחצים' })).not.toBeInTheDocument();
    expect(screen.queryByText(/אתם עלולים להפסיד/)).not.toBeInTheDocument();
  });
});

describe('StrategyDetailPage as an admin without two-factor', () => {
  it('shows the public page, says how to get the admin tools, and never calls the admin API', async () => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: false }),
    );
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderApp(
      <Routes>
        <Route path="/strategies/:id" element={<StrategyDetailPage />} />
      </Routes>,
      { route: '/strategies/bot-1', botsClient: client, client: auth },
    );
    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'BTC 1D' })).toBeInTheDocument();
    expect(screen.getByText(/יש להפעיל אימות דו-שלבי/)).toBeVisible();
    expect(client.admin.getBot).not.toHaveBeenCalled();
  });
});

/** What a page may carry, as the design has it (docs/design/trading.md, rule 2 and round 4): the character, and the filled buttons. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('StrategyDetailPage - the new look (docs/design/trading.md)', () => {
  it('has the orange "להתחיל לסחור" as the only filled button, and no character (a page of risk)', async () => {
    const client = createFakeBotsClient();
    client.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    renderPage(client);
    await waitForLoaded();

    expect(filledOnes()).toEqual([screen.getByRole('link', { name: 'להתחיל לסחור' })]);
    expect(orOf()).toBeNull();
  });
});
