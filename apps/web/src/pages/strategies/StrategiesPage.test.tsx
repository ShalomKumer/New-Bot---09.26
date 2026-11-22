import { screen, within } from '@testing-library/react';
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
import { waitForLoaded } from '../../test/loading.js';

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

// The loading state of the DNA is a status with no name of its own: its word is its text.
const listOf = () => screen.getByRole('list', { name: 'אסטרטגיות' });
/** The rows of the list: its own items, not the chips inside them. */
const rowsOf = () => [...listOf().children] as HTMLElement[];

describe('StrategiesPage', () => {
  it('shows a spinner, then the empty state when there are no strategies', async () => {
    renderPage();

    await waitForLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'אסטרטגיות' })).toBeInTheDocument();
    expect(screen.getByText('אין עדיין אסטרטגיות זמינות.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'אסטרטגיות' })).not.toBeInTheDocument();
  });

  it('lists each strategy with a link to its page and a "start trading" button, and the chips of what it trades', async () => {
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
    const chips = within(screen.getByRole('list', { name: 'פרטי האסטרטגיה' }));
    expect(chips.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'BTCUSDT',
      '1D',
      'Binance',
    ]);
  });

  it('says the risk above the list, in the serious zone, with the way to the disclosure', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([sampleCatalogBot({ name: 'BTC 1D' })]);
    renderPage(client);
    await waitForLoaded();

    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('אתם עלולים להפסיד את כל הכסף שבחשבון המסחר.');
    expect(within(note).getByRole('link', { name: 'גילוי סיכונים' })).toHaveAttribute(
      'href',
      '/legal/risk',
    );
    // The list says the risk; what the bot trades with is said on the page of one strategy.
    expect(note).not.toHaveTextContent('100%');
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

  it('keeps the two links of a row separate - never a link inside a link', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' })]);
    renderPage(client);
    await waitForLoaded();

    const row = rowsOf()[0] as HTMLElement;
    const start = within(row).getByRole('link', { name: /להתחיל לסחור/ });
    const title = within(row).getByRole('link', { name: 'BTC 1D' });

    expect(start.parentElement?.closest('a')).toBeNull();
    expect(title.parentElement?.closest('a')).toBeNull();
    expect(row.closest('a')).toBeNull();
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

  it('says that something went wrong, by the code and not by the server text, and tries again on a press', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'a secret detail'));
    client.listBots.mockResolvedValueOnce([sampleCatalogBot({ name: 'BTC 1D' })]);
    renderPage(client);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('משהו השתבש');
    expect(alert).not.toHaveTextContent('a secret detail');
    screen.getByRole('button', { name: 'נסו שוב' }).click();

    expect(await screen.findByRole('link', { name: 'BTC 1D' })).toBeInTheDocument();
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

  // Decided by the user on 2026-11-22: sad Or is over the card of a load error on the operator's pages too, and the page's one orange
  // button ("אסטרטגיה חדשה") stays the only one, so the retry of the card is an outline.
  it('has sad Or over the card of its load error, and keeps "אסטרטגיה חדשה" as the one orange button', async () => {
    const client = createFakeBotsClient();
    client.admin.listBots.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderAsAdmin(client);

    await screen.findByRole('alert');
    expect(document.querySelectorAll('main [data-or="peek"]')).toHaveLength(1);
    expect(document.querySelector('main [data-load-error] [data-or="peek"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'נסו שוב' })).not.toHaveClass('bg-cta');
    const orange = [...document.querySelectorAll('main .bg-cta')];
    expect(orange).toHaveLength(1);
    expect(orange[0]).toHaveTextContent('אסטרטגיה חדשה');
  });

  it('lists every strategy - drafts and inactive ones too - each with its state', async () => {
    const client = createFakeBotsClient();
    client.admin.listBots.mockResolvedValue([
      sampleAdminBot({ id: 'a', name: 'פעילה אחת', status: 'active' }),
      sampleAdminBot({ id: 'b', name: 'טיוטה אחת', status: 'draft' }),
      sampleAdminBot({ id: 'c', name: 'מושבתת אחת', status: 'paused' }),
    ]);
    renderAsAdmin(client);
    await waitForLoaded();

    expect(rowsOf()).toHaveLength(3);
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

  it('links to creating a new strategy, with the dashed note and not Or when there are none', async () => {
    const client = createFakeBotsClient();
    renderAsAdmin(client);
    await waitForLoaded();

    expect(screen.getByRole('link', { name: 'אסטרטגיה חדשה' })).toHaveAttribute(
      'href',
      '/strategies/new',
    );
    expect(screen.getByText('עדיין לא נוצרו אסטרטגיות.')).toBeInTheDocument();
    expect(document.querySelector('[data-or="peek"]')).toBeNull();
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
    expect(screen.getByText(/כדי לנהל אסטרטגיות ומדריכים יש להפעיל אימות דו-שלבי/)).toBeVisible();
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

/** What a page may carry, as the design has it (docs/design/trading.md, rules 2 and 8): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('StrategiesPage - the new look (docs/design/trading.md, rules 2 and 8)', () => {
  it('has Or over the card of a user with no strategies, and no orange anywhere', async () => {
    renderPage();
    await waitForLoaded();

    expect(orOf()).not.toBeNull();
    expect(filledOnes()).toEqual([]);
  });

  it('has no orange on a row, even an active one: the orange is on the page of the strategy', async () => {
    const client = createFakeBotsClient();
    client.listBots.mockResolvedValue([
      sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }),
      sampleCatalogBot({ id: 'bot-2', name: 'ETH 4H' }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(orOf()).toBeNull();
    expect(filledOnes()).toEqual([]);
    for (const link of screen.getAllByRole('link', { name: /להתחיל לסחור/ })) {
      expect(link.className).toContain('border-line-strong');
    }
  });

  it('gives an operator exactly one filled button: "אסטרטגיה חדשה"', async () => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const client = createFakeBotsClient();
    client.admin.listBots.mockResolvedValue([sampleAdminBot({ name: 'פעילה אחת' })]);
    renderPage(client, auth);
    await waitForLoaded();

    expect(filledOnes()).toEqual([screen.getByRole('link', { name: 'אסטרטגיה חדשה' })]);
  });
});
